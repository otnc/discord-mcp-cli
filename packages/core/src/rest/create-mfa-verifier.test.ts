import { describe, expect, it, vi } from 'vitest'
import { createMfaVerifier } from './create-mfa-verifier'
import { DiscordApiError, DiscordRestError, type MfaMethod, MfaRequiredError } from './errors'
import type { RequestOptions } from './rest-client'

const TOTP: MfaMethod[] = [{ type: 'totp', backup_codes_allowed: true }, { type: 'sms' }]

const mfaRequired = (ticket: string, methods: readonly MfaMethod[] = TOTP) =>
  new MfaRequiredError('PATCH /guilds/1', 401, ticket, methods)

type Call = { method: string; path: string; options: RequestOptions | undefined }

// Stands in for Discord: the guild route needs the MFA header, and each refusal carries a new ticket.
const createDiscord = ({ acceptedToken = 'jwt' } = {}) => {
  const calls: Call[] = []
  const tickets = (() => {
    let issued = 0
    return () => `ticket-${++issued}`
  })()
  const request = vi.fn(async (method: string, path: string, options?: RequestOptions) => {
    calls.push({ method, path, options })
    if (path === '/mfa/finish') return { token: 'jwt' }
    if (options?.headers?.['X-Discord-MFA-Authorization'] === acceptedToken) return { id: '1' }
    throw mfaRequired(tickets())
  })
  return { rest: { request }, calls }
}

const clock = () => {
  const state = { now: 0 }
  return { now: () => state.now, advance: (ms: number) => (state.now += ms) }
}

describe('createMfaVerifier', () => {
  it('passes requests through when Discord does not ask for MFA', async () => {
    const request = vi.fn(async () => ({ id: '1' }))
    const askCode = vi.fn(async () => '123456')
    const verifying = createMfaVerifier({ request }).withVerification(askCode)
    await expect(verifying.request('GET', '/users/@me')).resolves.toEqual({ id: '1' })
    expect(askCode).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('finishes the verification with the asked code and retries with the JWT', async () => {
    const { rest, calls } = createDiscord()
    const askCode = vi.fn(async () => '123456')
    const verifying = createMfaVerifier(rest).withVerification(askCode)
    await expect(
      verifying.request('PATCH', '/guilds/1', {
        body: { name: 'x' },
        reason: 'why',
        headers: { 'X-Test': '1' },
      }),
    ).resolves.toEqual({ id: '1' })
    expect(askCode).toHaveBeenCalledWith(expect.objectContaining({ ticket: 'ticket-1' }))
    expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
      'PATCH /guilds/1',
      'POST /mfa/finish',
      'PATCH /guilds/1',
    ])
    expect(calls[1].options?.body).toEqual({ ticket: 'ticket-1', mfa_type: 'totp', data: '123456' })
    expect(calls[2].options).toEqual({
      body: { name: 'x' },
      reason: 'why',
      headers: { 'X-Test': '1', 'X-Discord-MFA-Authorization': 'jwt' },
    })
  })

  it('verifies with a backup code when Discord offers no authenticator app', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(mfaRequired('ticket-1', [{ type: 'backup' }, { type: 'sms' }]))
      .mockResolvedValueOnce({ token: 'jwt' })
      .mockResolvedValueOnce({ id: '1' })
    await createMfaVerifier({ request })
      .withVerification(async () => 'abcd-efgh')
      .request('PATCH', '/guilds/1')
    expect(request.mock.calls[1][2]).toEqual({
      body: { ticket: 'ticket-1', mfa_type: 'backup', data: 'abcd-efgh' },
    })
  })

  it('refuses without asking when Discord offers no method a typed code can verify', async () => {
    const request = vi.fn(async () =>
      Promise.reject(mfaRequired('ticket-1', [{ type: 'webauthn' }, { type: 'sms' }])),
    )
    const askCode = vi.fn(async () => '123456')
    const error = await createMfaVerifier({ request })
      .withVerification(askCode)
      .request('PATCH', '/guilds/1')
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DiscordRestError)
    expect(error).not.toBeInstanceOf(MfaRequiredError)
    expect((error as Error).message).toBe(
      'PATCH /guilds/1 needs multi-factor authentication by webauthn, sms, which this tool cannot do. Do this action in the official Discord client.',
    )
    expect(askCode).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('reuses the JWT for five minutes, then asks again', async () => {
    const { rest } = createDiscord()
    const time = clock()
    const askCode = vi.fn(async () => '123456')
    const verifying = createMfaVerifier(rest, time.now).withVerification(askCode)
    await verifying.request('PATCH', '/guilds/1')
    time.advance(5 * 60_000 - 1)
    await verifying.request('PATCH', '/guilds/1')
    expect(askCode).toHaveBeenCalledTimes(1)
    time.advance(1)
    await verifying.request('PATCH', '/guilds/1')
    expect(askCode).toHaveBeenCalledTimes(2)
  })

  it('shares the JWT between clients of the same verifier, whoever asks', async () => {
    const { rest } = createDiscord()
    const verifier = createMfaVerifier(rest)
    await verifier.withVerification(async () => '123456').request('PATCH', '/guilds/1')
    const refuse = vi.fn(async (required: MfaRequiredError) => Promise.reject(required))
    await expect(verifier.withVerification(refuse).request('PATCH', '/guilds/1')).resolves.toEqual({
      id: '1',
    })
    expect(refuse).not.toHaveBeenCalled()
  })

  it('drops a JWT that Discord rejects, so the next call asks', async () => {
    const { rest } = createDiscord({ acceptedToken: 'never' })
    const askCode = vi.fn(async () => '123456')
    const verifying = createMfaVerifier(rest).withVerification(askCode)
    await expect(verifying.request('PATCH', '/guilds/1')).rejects.toBeInstanceOf(MfaRequiredError)
    await expect(verifying.request('PATCH', '/guilds/1')).rejects.toBeInstanceOf(MfaRequiredError)
    expect(askCode).toHaveBeenCalledTimes(2)
  })

  it('sends nothing more when asking for the code fails', async () => {
    const { rest, calls } = createDiscord()
    const verifying = createMfaVerifier(rest).withVerification(async (required) =>
      Promise.reject(required),
    )
    await expect(verifying.request('PATCH', '/guilds/1')).rejects.toBeInstanceOf(MfaRequiredError)
    expect(calls).toHaveLength(1)
  })

  it('keeps no JWT when Discord refuses the code', async () => {
    const wrongCode = new DiscordApiError('POST /mfa/finish', 400, 60008, undefined, 'Invalid')
    const request = vi
      .fn()
      .mockRejectedValueOnce(mfaRequired('ticket-1'))
      .mockRejectedValueOnce(wrongCode)
      .mockRejectedValueOnce(mfaRequired('ticket-2'))
      .mockResolvedValueOnce({ token: 'jwt' })
      .mockResolvedValueOnce({ id: '1' })
    const askCode = vi.fn(async () => '000000')
    const verifying = createMfaVerifier({ request }).withVerification(askCode)
    await expect(verifying.request('PATCH', '/guilds/1')).rejects.toBe(wrongCode)
    await expect(verifying.request('PATCH', '/guilds/1')).resolves.toEqual({ id: '1' })
    expect(askCode).toHaveBeenCalledTimes(2)
  })
})
