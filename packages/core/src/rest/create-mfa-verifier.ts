import { z } from 'zod'
import { DiscordRestError, MfaRequiredError } from './errors'
import type { RestClient } from './rest-client'

const MfaFinishResponseSchema = z.object({ token: z.string() })

// Discord says the JWT lasts five minutes; the clock starts before the request, so it ends early, never late.
const MFA_TOKEN_LIFETIME_MS = 5 * 60_000

/**
 * The authenticator type a typed code can verify with: an authenticator app
 * code (`totp`, which also takes backup codes when Discord allows it), else a
 * backup code. `undefined` when Discord offers neither, such as SMS or WebAuthn only.
 */
export const codeMfaType = (methods: MfaRequiredError['methods']) =>
  methods.some((method) => method.type === 'totp')
    ? ('totp' as const)
    : methods.some((method) => method.type === 'backup')
      ? ('backup' as const)
      : undefined

/**
 * Handles Discord's MFA verification for a user account. A client from
 * `withVerification` sends each request through `rest`; when Discord answers
 * with `MfaRequiredError`, it gets a code from `askCode`, sends it to
 * `POST /mfa/finish`, and retries the request once with the returned JWT in
 * `X-Discord-MFA-Authorization`. The JWT is kept for five minutes and reused
 * without asking; one that Discord rejects is dropped, so the next call asks.
 *
 * `askCode` may throw instead, such as the error it is given when nobody can
 * answer. Rejects with a `DiscordRestError` when Discord offers no method a
 * typed code can verify, and with Discord's error for a wrong code.
 *
 * @example
 * const verifier = createMfaVerifier(rest)
 * const verifying = verifier.withVerification(async () => readCodeFromPerson())
 * await verifying.request('PATCH', '/guilds/1', { body: { name: 'x' } })
 */
export const createMfaVerifier = (rest: RestClient, now = Date.now) => {
  let verified: { token: string; expiresAt: number } | undefined

  const verify = async (
    required: MfaRequiredError,
    askCode: (required: MfaRequiredError) => Promise<string>,
  ) => {
    const type = codeMfaType(required.methods)
    if (type === undefined) {
      throw new DiscordRestError(
        `${required.route} needs multi-factor authentication by ${required.methods.map((method) => method.type).join(', ')}, which this tool cannot do. Do this action in the official Discord client.`,
      )
    }
    const code = await askCode(required)
    const startedAt = now()
    const { token } = MfaFinishResponseSchema.parse(
      await rest.request('POST', '/mfa/finish', {
        body: { ticket: required.ticket, mfa_type: type, data: code },
      }),
    )
    verified = { token, expiresAt: startedAt + MFA_TOKEN_LIFETIME_MS }
    return token
  }

  const withVerification = (askCode: (required: MfaRequiredError) => Promise<string>) => {
    const request: RestClient['request'] = async (method, path, options = {}) => {
      try {
        return await rest.request(method, path, options)
      } catch (error) {
        if (!(error instanceof MfaRequiredError)) throw error
        const token =
          verified !== undefined && now() < verified.expiresAt
            ? verified.token
            : await verify(error, askCode)
        try {
          return await rest.request(method, path, {
            ...options,
            headers: { ...options.headers, 'X-Discord-MFA-Authorization': token },
          })
        } catch (retryError) {
          if (retryError instanceof MfaRequiredError) verified = undefined
          throw retryError
        }
      }
    }
    return { request }
  }

  return { withVerification }
}

export type MfaVerifier = ReturnType<typeof createMfaVerifier>
