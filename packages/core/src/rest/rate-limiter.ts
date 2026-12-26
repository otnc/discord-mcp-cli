import { z } from 'zod'
import { routeOf } from './route-of'

const RateLimitBodySchema = z.object({
  retry_after: z.number().nonnegative(),
  global: z.boolean().optional(),
})

const FALLBACK_RETRY_AFTER_MS = 1000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const readRetryAfter = async (response: Response) => {
  // Cloned because a 429 given up on is returned with its body unread.
  const body = RateLimitBodySchema.safeParse(
    await response
      .clone()
      .json()
      .catch(() => undefined),
  )
  const headerSeconds = Number(response.headers.get('retry-after'))
  const retryAfterMs = body.success
    ? body.data.retry_after * 1000
    : Number.isFinite(headerSeconds) && headerSeconds > 0
      ? headerSeconds * 1000
      : FALLBACK_RETRY_AFTER_MS
  const global =
    (body.success && body.data.global === true) ||
    response.headers.get('x-ratelimit-global') === 'true'
  return { retryAfterMs, global }
}

type Route = ReturnType<typeof routeOf>

export type RateLimiterOptions = {
  /** Requests allowed per second across all routes. Discord's global limit is 50. */
  globalLimitPerSecond?: number
  /** How many times a request answered with 429 is sent again before the 429 is returned. */
  maxRetries?: number
  /**
   * The longest `retry_after` the limiter waits out. A 429 asking for longer,
   * such as the half-hour limits Discord puts on some guild settings, is
   * returned at once instead of holding the caller.
   */
  maxRetryAfterMs?: number
}

/**
 * Paces requests to Discord. Requests on the same route run one at a time in
 * call order. Before each one, the limiter waits for the route's bucket (learned
 * from `X-RateLimit-*` headers), for any global pause, and for the per-second
 * global limit. A 429 is retried after its `retry_after`, pausing every route
 * when Discord marks it global, and returned as is once retries run out or
 * when `retry_after` is longer than `maxRetryAfterMs`.
 *
 * @example
 * const limiter = createRateLimiter()
 * const response = await limiter.schedule('GET', '/channels/1/messages', () => fetch(url, init))
 */
export const createRateLimiter = ({
  globalLimitPerSecond = 50,
  maxRetries = 3,
  maxRetryAfterMs = 60_000,
}: RateLimiterOptions = {}) => {
  // Keyed by route template (major ID masked), so the number of entries is
  // bounded by the routes themselves, not by the channels seen.
  const bucketHashes = new Map<string, string>()
  const buckets = new Map<string, { remaining: number; resetAt: number }>()
  const routeQueues = new Map<string, Promise<unknown>>()
  const recentSendTimes: number[] = []
  let globalResumeAt = 0

  const templateOf = (route: Route) =>
    route.key.replace(/^(\S+ \/(?:channels|guilds|webhooks)\/)[^/]+/, '$1:id')

  const bucketKey = (route: Route) =>
    `${bucketHashes.get(templateOf(route)) ?? route.key}:${route.major}`

  // A bucket whose window has reset carries no information, so drop it
  // instead of keeping an entry per channel, guild or webhook forever.
  const dropResetBuckets = (now: number) => {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key)
    }
  }

  const waitForCapacity = async (route: Route) => {
    for (;;) {
      const now = Date.now()
      dropResetBuckets(now)
      while (recentSendTimes.length > 0 && recentSendTimes[0] <= now - 1000) recentSendTimes.shift()
      const bucket = buckets.get(bucketKey(route))
      const waitUntil = Math.max(
        globalResumeAt,
        bucket && bucket.remaining <= 0 ? bucket.resetAt : 0,
        recentSendTimes.length >= globalLimitPerSecond ? recentSendTimes[0] + 1000 : 0,
      )
      if (waitUntil <= now) {
        recentSendTimes.push(now)
        if (bucket) bucket.remaining -= 1
        return
      }
      await sleep(waitUntil - now)
    }
  }

  const learnBucket = (route: Route, headers: Headers) => {
    const hash = headers.get('x-ratelimit-bucket')
    const remaining = headers.get('x-ratelimit-remaining')
    const resetAfter = headers.get('x-ratelimit-reset-after')
    if (hash === null || remaining === null || resetAfter === null) return
    bucketHashes.set(templateOf(route), hash)
    buckets.set(bucketKey(route), {
      remaining: Number(remaining),
      resetAt: Date.now() + Number(resetAfter) * 1000,
    })
  }

  const send = async (
    route: Route,
    request: () => Promise<Response>,
    retriesLeft: number,
  ): Promise<Response> => {
    await waitForCapacity(route)
    const response = await request()
    learnBucket(route, response.headers)
    if (response.status !== 429 || retriesLeft === 0) return response

    const { retryAfterMs, global } = await readRetryAfter(response)
    if (retryAfterMs > maxRetryAfterMs) return response
    const resumeAt = Date.now() + retryAfterMs
    if (global) globalResumeAt = Math.max(globalResumeAt, resumeAt)
    else buckets.set(bucketKey(route), { remaining: 0, resetAt: resumeAt })
    return send(route, request, retriesLeft - 1)
  }

  const schedule = (method: string, path: string, request: () => Promise<Response>) => {
    const route = routeOf(method, path)
    // The major parameter is part of the queue identity, so requests that
    // Discord buckets separately (another channel, or the same webhook or
    // interaction application with another token) do not wait for each other.
    const queueKey = `${route.key}:${route.major}`
    const previous = routeQueues.get(queueKey) ?? Promise.resolve()
    const result = previous.then(() => send(route, request, maxRetries))
    // The queue only orders requests; each caller handles its own failure through `result`.
    const settled = result.then(
      () => undefined,
      () => undefined,
    )
    routeQueues.set(queueKey, settled)
    void settled.then(() => {
      if (routeQueues.get(queueKey) === settled) routeQueues.delete(queueKey)
    })
    return result
  }

  return { schedule }
}
