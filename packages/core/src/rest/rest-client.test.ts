import { describe, expect, it, vi } from 'vitest'
import {
  CaptchaRequiredError,
  CircuitOpenError,
  DiscordApiError,
  DiscordRestError,
  MfaRequiredError,
} from './errors'
import { createRestClient } from './rest-client'

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    ...init,
    headers: { 'content-type': 'application/json', ...init.headers },
  })

/** A fetch stand-in that answers with the queued responses and keeps what it was sent. */
const createFetch = (...responses: Response[]) =>
  vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => responses.shift() ?? json({}))

const sentRequest = (fetch: ReturnType<typeof createFetch>, call = 0) => {
  const [url, init] = fetch.mock.calls[call]
  return { url: String(url), init: init ?? {}, headers: new Headers(init?.headers) }
}

const client = (fetch: ReturnType<typeof createFetch>, options = {}) =>
  createRestClient({
    baseUrl: 'https://discord.com/api/v10',
    headers: () => ({ Authorization: 'Bot t' }),
    fetch,
    ...options,
  })

describe('createRestClient', () => {
  it('sends the base headers and resolves to the JSON body', async () => {
    const fetch = createFetch(json({ id: '1' }))
    await expect(client(fetch).request('GET', '/users/@me')).resolves.toEqual({ id: '1' })
    const { url, init, headers } = sentRequest(fetch)
    expect(url).toBe('https://discord.com/api/v10/users/@me')
    expect(init.method).toBe('GET')
    expect(headers.get('authorization')).toBe('Bot t')
    expect(init.body).toBeUndefined()
  })

  it('appends query values, repeating arrays and skipping undefined', async () => {
    const fetch = createFetch()
    await client(fetch).request('GET', '/guilds/1/members', {
      query: { limit: 100, after: undefined, with_counts: true, ids: ['2', '3'] },
    })
    expect(sentRequest(fetch).url).toBe(
      'https://discord.com/api/v10/guilds/1/members?limit=100&with_counts=true&ids=2&ids=3',
    )
  })

  it('sends a JSON body with its content type', async () => {
    const fetch = createFetch()
    await client(fetch).request('POST', '/channels/1/messages', { body: { content: 'hi' } })
    const { init, headers } = sentRequest(fetch)
    expect(init.body).toBe('{"content":"hi"}')
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('URL-encodes the audit log reason', async () => {
    const fetch = createFetch()
    await client(fetch).request('DELETE', '/channels/1', { reason: 'スパム対策 & cleanup' })
    expect(sentRequest(fetch).headers.get('x-audit-log-reason')).toBe(
      encodeURIComponent('スパム対策 & cleanup'),
    )
  })

  it('adds the headers of one request to the base headers', async () => {
    const fetch = createFetch()
    await client(fetch).request('POST', '/webhooks/1/token/github', {
      headers: { 'X-GitHub-Event': 'push' },
    })
    expect(sentRequest(fetch).headers.get('x-github-event')).toBe('push')
    expect(sentRequest(fetch).headers.get('authorization')).not.toBeNull()
  })

  it('sends files as multipart with the body in payload_json', async () => {
    const fetch = createFetch()
    await client(fetch).request('POST', '/channels/1/messages', {
      body: { content: 'see attached' },
      files: [
        { name: 'a.txt', data: new Blob(['A']) },
        { name: 'b.png', data: new Blob(['B'], { type: 'image/png' }) },
      ],
    })
    const { init, headers } = sentRequest(fetch)
    const form = init.body as FormData
    expect(form.get('payload_json')).toBe('{"content":"see attached"}')
    expect((form.get('files[0]') as File).name).toBe('a.txt')
    expect(await (form.get('files[1]') as File).text()).toBe('B')
    expect(headers.get('content-type')).toBeNull()
  })

  it('sends form fields as separate multipart parts, for routes that take no payload_json', async () => {
    const fetch = createFetch()
    await client(fetch).request('POST', '/guilds/1/stickers', {
      form: { name: 'wave', tags: 'wave', file: { name: 'wave.png', data: new Blob(['PNG']) } },
    })
    const { init, headers } = sentRequest(fetch)
    const form = init.body as FormData
    expect([...form.keys()]).toEqual(['name', 'tags', 'file'])
    expect(form.get('name')).toBe('wave')
    expect((form.get('file') as File).name).toBe('wave.png')
    expect(await (form.get('file') as File).text()).toBe('PNG')
    expect(headers.get('content-type')).toBeNull()
  })

  it.each([
    ['204', new Response(null, { status: 204 }), undefined],
    ['a text body', new Response('ok', { headers: { 'content-type': 'text/plain' } }), 'ok'],
    [
      'an image as a data URI',
      new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
        headers: { 'content-type': 'image/png' },
      }),
      'data:image/png;base64,iVBORw==',
    ],
  ])('resolves %s', async (_, response, expected) => {
    await expect(client(createFetch(response)).request('POST', '/x')).resolves.toBe(expected)
  })

  it('rejects an error status with the Discord error code and details', async () => {
    const errors = { content: { _errors: [{ code: 'BASE_TYPE_REQUIRED' }] } }
    const fetch = createFetch(
      json({ code: 50006, message: 'Cannot send an empty message', errors }, { status: 400 }),
    )
    const error = await client(fetch)
      .request('POST', '/channels/1/messages', { body: {} })
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(DiscordApiError)
    expect(error).toMatchObject({
      status: 400,
      code: 50006,
      errors,
      route: 'POST /channels/1/messages',
      message:
        'POST /channels/1/messages failed with 400 (code 50006): Cannot send an empty message',
    })
  })

  it('reports a CAPTCHA challenge as its own error without retrying or passing on the challenge', async () => {
    const fetch = createFetch(
      json(
        {
          captcha_key: ['captcha-required'],
          captcha_sitekey: 'site-key',
          captcha_service: 'hcaptcha',
          captcha_rqdata: 'rq-data',
          captcha_rqtoken: 'rq-token',
        },
        { status: 400 },
      ),
    )
    const error = await client(fetch)
      .request('POST', '/users/@me/channels', { body: { recipients: ['1'] } })
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(CaptchaRequiredError)
    expect(error).toBeInstanceOf(DiscordApiError)
    expect(error).toMatchObject({ status: 400, code: undefined, service: 'hcaptcha' })
    expect((error as Error).message).toBe(
      'POST /users/@me/channels failed with 400: Discord asked for a CAPTCHA (hcaptcha). This tool does not solve CAPTCHAs; do this action once in the official Discord client, then try again.',
    )
    expect(JSON.stringify(error)).not.toMatch(/site-key|rq-data|rq-token/)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('reports an MFA requirement with its ticket and methods, keeping the ticket out of the message', async () => {
    const fetch = createFetch(
      json(
        {
          message: 'Two factor is required for this operation',
          code: 60003,
          mfa: {
            ticket: 'mfa-ticket',
            methods: [{ type: 'totp', backup_codes_allowed: true }, { type: 'sms' }],
          },
        },
        { status: 401 },
      ),
    )
    const error = await client(fetch)
      .request('PATCH', '/guilds/1', { body: { name: 'x' } })
      .catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(MfaRequiredError)
    expect(error).toMatchObject({
      status: 401,
      code: 60003,
      ticket: 'mfa-ticket',
      methods: [{ type: 'totp', backup_codes_allowed: true }, { type: 'sms' }],
    })
    expect((error as Error).message).toBe(
      'PATCH /guilds/1 failed with 401 (code 60003): Discord asked for multi-factor authentication (totp, sms). Run this where a person can enter an authenticator or backup code, or do it in the official Discord client.',
    )
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('falls back to the status text for a non-JSON error', async () => {
    const fetch = createFetch(new Response('<html>', { status: 502, statusText: 'Bad Gateway' }))
    await expect(client(fetch).request('GET', '/gateway')).rejects.toThrow(
      'GET /gateway failed with 502: Bad Gateway',
    )
  })

  it('keeps a webhook token out of the error message', async () => {
    const fetch = createFetch(json({ code: 10015, message: 'Unknown Webhook' }, { status: 404 }))
    await expect(client(fetch).request('POST', '/webhooks/1/sup3r-secret')).rejects.toThrow(
      'POST /webhooks/1/:token failed with 404',
    )
  })

  it.each([
    ['an absolute URL', 'https://evil.test/x'],
    ['a protocol-relative URL', '//evil.test/x'],
    ['a path without a leading slash', 'users/@me'],
    ['a .. segment', '/channels/../users/@me'],
    ['an encoded .. segment', '/channels/%2E%2e/users/@me'],
    ['a .. segment between backslashes', '/guilds/1/x\\..\\..\\..\\channels\\9'],
    ['a .. segment split by a tab', '/guilds/1/.\t./2'],
    ['a .. segment before a trailing space', '/guilds/1/.. '],
  ])('refuses %s without sending it', async (_, path) => {
    const fetch = createFetch()
    await expect(client(fetch).request('GET', path)).rejects.toThrow(DiscordRestError)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('keeps sending after a 401 that refuses one route to the token', async () => {
    const fetch = createFetch(
      json({ code: 50001, message: 'Missing Access' }, { status: 401 }),
      json({ id: '1' }),
    )
    const rest = client(fetch)
    await expect(rest.request('GET', '/oauth2/@me')).rejects.toThrow('Missing Access')
    await expect(rest.request('GET', '/users/@me')).resolves.toEqual({ id: '1' })
  })

  it('stops sending after a 401', async () => {
    const fetch = createFetch(json({ code: 0, message: '401: Unauthorized' }, { status: 401 }))
    const rest = client(fetch)
    await expect(rest.request('GET', '/users/@me')).rejects.toBeInstanceOf(DiscordApiError)
    await expect(rest.request('GET', '/users/@me')).rejects.toBeInstanceOf(CircuitOpenError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('names the wait in the error for a 429 too long to wait out', async () => {
    const fetch = createFetch(
      json(
        { message: 'You are being rate limited.', retry_after: 2331.9, global: false },
        { status: 429 },
      ),
    )
    const rest = client(fetch)
    await expect(rest.request('PATCH', '/guilds/1/widget')).rejects.toThrow(
      'PATCH /guilds/1/widget failed with 429: You are being rate limited. Retry after 2332 seconds.',
    )
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('counts 429s retried by the rate limiter toward the circuit breaker', async () => {
    const limited = () =>
      json(
        { message: 'You are being rate limited.', retry_after: 0, global: false },
        { status: 429 },
      )
    const fetch = createFetch(limited(), limited(), limited())
    const rest = client(fetch, { invalidRequestLimit: 2, maxRetries: 5 })
    await expect(rest.request('GET', '/users/@me')).rejects.toBeInstanceOf(CircuitOpenError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
