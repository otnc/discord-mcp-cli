import { z } from 'zod'
import { bytesToBase64 } from '../settings-proto/base64'
import { type CircuitBreakerOptions, createCircuitBreaker } from './circuit-breaker'
import { CaptchaRequiredError, DiscordApiError, DiscordRestError, MfaRequiredError } from './errors'
import { createRateLimiter, type RateLimiterOptions } from './rate-limiter'
import { routeOf } from './route-of'

const ErrorBodySchema = z.object({
  code: z.number().optional(),
  message: z.string(),
  errors: z.unknown().optional(),
  retry_after: z.number().optional(),
})

const CaptchaBodySchema = z.object({
  captcha_key: z.array(z.string()),
  captcha_service: z.string().default('unknown'),
})

const MfaBodySchema = z.object({
  code: z.literal(60003),
  mfa: z.object({
    ticket: z.string(),
    methods: z.array(z.object({ type: z.string(), backup_codes_allowed: z.boolean().optional() })),
  }),
})

// Cloned, since the caller reads the body afterwards.
const readErrorCode = async (response: Response) => {
  const body = ErrorBodySchema.safeParse(
    await response
      .clone()
      .json()
      .catch(() => undefined),
  )
  return body.success ? body.data.code : undefined
}

export type QueryValue = string | number | boolean | readonly (string | number | boolean)[]

export type FileAttachment = {
  name: string
  data: Blob
}

export type RequestOptions = {
  query?: Record<string, QueryValue | undefined>
  /** JSON body. With `files`, it is sent as the `payload_json` part. */
  body?: unknown
  /** Sent as `files[0]`, `files[1]`, ... in a multipart body. */
  files?: readonly FileAttachment[]
  /**
   * Sent as a multipart body with one part per field, for routes that read
   * their fields from the form rather than from `payload_json`. Replaces
   * `body` and `files`.
   */
  form?: Record<string, string | FileAttachment>
  /** Recorded in the guild audit log, through the `X-Audit-Log-Reason` header. */
  reason?: string
  /** Sent on top of the client's headers, such as `X-GitHub-Event`. */
  headers?: Record<string, string>
  signal?: AbortSignal
}

export type RestClientOptions = RateLimiterOptions &
  CircuitBreakerOptions & {
    /** Prefix for every request path, such as `https://discord.com/api/v10`. */
    baseUrl: string
    /**
     * Called for each request for the headers to send with it, such as
     * `Authorization`, so headers that change over time stay current.
     */
    headers: () => Record<string, string> | Promise<Record<string, string>>
    fetch?: typeof globalThis.fetch
  }

// The URL parser resolves `%2e%2e` like `..`, so encoded dot segments are refused too.
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i

// The URL parser also turns a backslash into a slash, and drops tabs, newlines and surrounding spaces, so any of them could hide a dot segment.
const REWRITTEN_BY_URL_PARSER = /[\\\s\p{Cc}]/u

const assertRelativePath = (path: string) => {
  const pathPart = path.split('?')[0]
  if (
    !/^(\/[^/?#]+)*\/?$/.test(pathPart) ||
    REWRITTEN_BY_URL_PARSER.test(pathPart) ||
    pathPart.split('/').some((segment) => DOT_SEGMENT.test(segment))
  ) {
    throw new DiscordRestError(`Request path must be relative to the API base, like /users/@me`)
  }
}

const appendQuery = (url: URL, query: RequestOptions['query']) => {
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined) continue
    for (const item of [value].flat()) url.searchParams.append(name, String(item))
  }
}

const encodeBody = ({ body, files, form: fields }: RequestOptions) => {
  if (fields) {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === 'string') form.append(name, value)
      else form.append(name, value.data, value.name)
    }
    return { body: form, contentType: undefined }
  }
  if (files && files.length > 0) {
    const form = new FormData()
    if (body !== undefined) form.append('payload_json', JSON.stringify(body))
    files.forEach((file, index) => {
      form.append(`files[${index}]`, file.data, file.name)
    })
    return { body: form, contentType: undefined }
  }
  if (body === undefined) return { body: undefined, contentType: undefined }
  return { body: JSON.stringify(body), contentType: 'application/json' }
}

const readBody = async (response: Response) => {
  if (response.status === 204) return undefined
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.startsWith('application/json')) return (await response.json()) as unknown
  // Images, such as a guild widget, would not survive being read as text.
  if (contentType.startsWith('image/')) {
    const base64 = bytesToBase64(new Uint8Array(await response.arrayBuffer()))
    return `data:${contentType.split(';')[0]};base64,${base64}`
  }
  return response.text()
}

/**
 * Sends requests to the Discord REST API with rate limiting, 429 retries and
 * a circuit breaker for repeated authentication failures. Paths are relative
 * to `baseUrl`; absolute URLs and `..` segments are refused.
 *
 * Resolves to the parsed JSON body (or text, an image as a data URI, or `undefined` for 204).
 * Rejects with `DiscordApiError` for an error status (`CaptchaRequiredError` for a CAPTCHA challenge,
 * `MfaRequiredError` when MFA must be verified), `CircuitOpenError` once the breaker opens,
 * and `DiscordRestError` for a malformed path.
 * Error messages name the masked route, never the full path, so webhook tokens stay out.
 *
 * @example
 * const rest = createRestClient({
 *   baseUrl: 'https://discord.com/api/v10',
 *   headers: () => ({ Authorization: `Bot ${token}` }),
 * })
 * await rest.request('POST', '/channels/1/messages', { body: { content: 'hi' } })
 */
export const createRestClient = ({
  baseUrl,
  headers,
  fetch = globalThis.fetch,
  ...options
}: RestClientOptions) => {
  const limiter = createRateLimiter(options)
  const breaker = createCircuitBreaker(options)

  const request = async (method: string, path: string, requestOptions: RequestOptions = {}) => {
    assertRelativePath(path)
    const url = new URL(`${baseUrl}${path}`)
    appendQuery(url, requestOptions.query)
    const { body, contentType } = encodeBody(requestOptions)
    const requestHeaders = new Headers({ ...(await headers()), ...requestOptions.headers })
    if (contentType) requestHeaders.set('Content-Type', contentType)
    if (requestOptions.reason !== undefined) {
      requestHeaders.set('X-Audit-Log-Reason', encodeURIComponent(requestOptions.reason))
    }

    const response = await limiter.schedule(
      method,
      path,
      async () => {
        breaker.assertClosed()
        const sent = await fetch(url, {
          method,
          headers: requestHeaders,
          body,
          signal: requestOptions.signal,
        })
        breaker.record(
          sent.status,
          sent.headers.get('x-ratelimit-scope'),
          sent.status === 401 ? await readErrorCode(sent) : undefined,
        )
        return sent
      },
      requestOptions.signal,
    )

    const responseBody = await readBody(response)
    if (response.ok) return responseBody
    const route = routeOf(method, path).key
    const captcha = CaptchaBodySchema.safeParse(responseBody)
    if (captcha.success) {
      throw new CaptchaRequiredError(route, response.status, captcha.data.captcha_service)
    }
    const mfa = MfaBodySchema.safeParse(responseBody)
    if (mfa.success) {
      throw new MfaRequiredError(route, response.status, mfa.data.mfa.ticket, mfa.data.mfa.methods)
    }
    const error = ErrorBodySchema.safeParse(responseBody)
    throw new DiscordApiError(
      route,
      response.status,
      error.success ? error.data.code : undefined,
      error.success ? error.data.errors : undefined,
      !error.success
        ? response.statusText
        : error.data.retry_after === undefined
          ? error.data.message
          : `${error.data.message} Retry after ${Math.ceil(error.data.retry_after)} seconds.`,
    )
  }

  return { request }
}

export type RestClient = ReturnType<typeof createRestClient>
