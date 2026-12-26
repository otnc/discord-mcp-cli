import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRateLimiter } from './rate-limiter'

const bucketHeaders = (hash: string, remaining: number, resetAfterSeconds: number) => ({
  'x-ratelimit-bucket': hash,
  'x-ratelimit-remaining': String(remaining),
  'x-ratelimit-reset-after': String(resetAfterSeconds),
})

const rateLimited = (retryAfterSeconds: number, global = false) =>
  new Response(
    JSON.stringify({
      message: 'You are being rate limited.',
      retry_after: retryAfterSeconds,
      global,
    }),
    {
      status: 429,
      headers: { 'content-type': 'application/json' },
    },
  )

/** Records when each request is sent and answers with the queued responses. */
const createServer = (...responses: Response[]) => {
  const sentAt: number[] = []
  const send = async () => {
    sentAt.push(Date.now())
    return responses.shift() ?? new Response(null, { status: 200 })
  }
  return { sentAt, send }
}

describe('createRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 0 })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('waits for an exhausted bucket to reset', async () => {
    const limiter = createRateLimiter()
    const server = createServer(new Response(null, { headers: bucketHeaders('h', 0, 2.5) }))
    await limiter.schedule('GET', '/channels/1/messages', server.send)

    const second = limiter.schedule('GET', '/channels/1/messages', server.send)
    await vi.advanceTimersByTimeAsync(2499)
    expect(server.sentAt).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(server.sentAt).toEqual([0, 2500])
    await second
  })

  it('does not wait while the bucket has requests left', async () => {
    const limiter = createRateLimiter()
    const server = createServer(new Response(null, { headers: bucketHeaders('h', 1, 5) }))
    await limiter.schedule('GET', '/channels/1/messages', server.send)
    await limiter.schedule('GET', '/channels/1/messages', server.send)
    expect(server.sentAt).toEqual([0, 0])
  })

  it('shares a bucket among routes with the same hash on the same channel', async () => {
    const limiter = createRateLimiter()
    const server = createServer(
      new Response(null, { headers: bucketHeaders('shared', 3, 4) }),
      new Response(null, { headers: bucketHeaders('shared', 0, 4) }),
    )
    await limiter.schedule('GET', '/channels/1/messages/2', server.send)
    await limiter.schedule('GET', '/channels/1/messages', server.send)

    const other = limiter.schedule('GET', '/channels/1/messages/2', server.send)
    await vi.advanceTimersByTimeAsync(3999)
    expect(server.sentAt).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    await other
    expect(server.sentAt).toEqual([0, 0, 4000])
  })

  it('does not hold back the same route on another channel', async () => {
    const limiter = createRateLimiter()
    const server = createServer(new Response(null, { headers: bucketHeaders('h', 0, 10) }))
    await limiter.schedule('GET', '/channels/1/messages', server.send)
    await limiter.schedule('GET', '/channels/2/messages', server.send)
    expect(server.sentAt).toEqual([0, 0])
  })

  it('retries a 429 after retry_after', async () => {
    const limiter = createRateLimiter()
    const server = createServer(rateLimited(1.5))
    const response = limiter.schedule('POST', '/channels/1/messages', server.send)
    await vi.advanceTimersByTimeAsync(1500)
    expect((await response).status).toBe(200)
    expect(server.sentAt).toEqual([0, 1500])
  })

  it('falls back to the Retry-After header when the 429 body has no retry_after', async () => {
    const limiter = createRateLimiter()
    const server = createServer(new Response('', { status: 429, headers: { 'retry-after': '2' } }))
    const response = limiter.schedule('GET', '/users/@me', server.send)
    await vi.advanceTimersByTimeAsync(2000)
    await response
    expect(server.sentAt).toEqual([0, 2000])
  })

  it('pauses every route after a global 429', async () => {
    const limiter = createRateLimiter()
    const server = createServer(rateLimited(3, true))
    const first = limiter.schedule('GET', '/channels/1/messages', server.send)
    await vi.advanceTimersByTimeAsync(0)
    const other = limiter.schedule('GET', '/guilds/9', server.send)
    await vi.advanceTimersByTimeAsync(3000)
    await Promise.all([first, other])
    expect(server.sentAt).toEqual([0, 3000, 3000])
  })

  it('returns the 429 once retries run out', async () => {
    const limiter = createRateLimiter({ maxRetries: 1 })
    const server = createServer(rateLimited(1), rateLimited(1), rateLimited(1))
    const response = limiter.schedule('GET', '/users/@me', server.send)
    await vi.advanceTimersByTimeAsync(1000)
    expect((await response).status).toBe(429)
    expect(server.sentAt).toHaveLength(2)
  })

  it('returns a 429 at once when its retry_after is longer than maxRetryAfterMs', async () => {
    const limiter = createRateLimiter({ maxRetryAfterMs: 60_000 })
    const server = createServer(rateLimited(2332))
    const response = await limiter.schedule('PATCH', '/guilds/1/widget', server.send)
    expect(response.status).toBe(429)
    expect(await response.json()).toMatchObject({ retry_after: 2332 })
    expect(server.sentAt).toEqual([0])
  })

  it('does not hold the next request on a route after a 429 it gave up on', async () => {
    const limiter = createRateLimiter({ maxRetryAfterMs: 60_000 })
    const server = createServer(rateLimited(2332))
    await limiter.schedule('PATCH', '/guilds/1/widget', server.send)
    await limiter.schedule('PATCH', '/guilds/1/widget', server.send)
    expect(server.sentAt).toEqual([0, 0])
  })

  it('holds requests beyond the per-second global limit', async () => {
    const limiter = createRateLimiter({ globalLimitPerSecond: 2 })
    const server = createServer()
    await limiter.schedule('GET', '/channels/1', server.send)
    await limiter.schedule('GET', '/channels/2', server.send)
    const third = limiter.schedule('GET', '/channels/3', server.send)
    await vi.advanceTimersByTimeAsync(999)
    expect(server.sentAt).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    await third
    expect(server.sentAt).toEqual([0, 0, 1000])
  })

  it('sends requests on one route one at a time, in call order', async () => {
    const limiter = createRateLimiter()
    const events: string[] = []
    const slow = async () => {
      events.push('first sent')
      await new Promise((resolve) => setTimeout(resolve, 100))
      events.push('first answered')
      return new Response(null)
    }
    const fast = async () => {
      events.push('second sent')
      return new Response(null)
    }
    const first = limiter.schedule('GET', '/channels/1/messages', slow)
    const second = limiter.schedule('GET', '/channels/1/messages', fast)
    await vi.advanceTimersByTimeAsync(100)
    await Promise.all([first, second])
    expect(events).toEqual(['first sent', 'first answered', 'second sent'])
  })

  it('keeps the route usable after a request fails', async () => {
    const limiter = createRateLimiter()
    const failed = limiter.schedule('GET', '/channels/1', async () => {
      throw new TypeError('fetch failed')
    })
    await expect(failed).rejects.toThrow('fetch failed')
    await expect(
      limiter.schedule('GET', '/channels/1', async () => new Response(null)),
    ).resolves.toBeInstanceOf(Response)
  })
  it('rejects when the signal aborts during a 429 wait, without retrying', async () => {
    const limiter = createRateLimiter()
    const server = createServer(rateLimited(1))
    const controller = new AbortController()
    const result = limiter.schedule('GET', '/users/1', server.send, controller.signal)
    const rejected = expect(result).rejects.toThrow('cancelled')
    await vi.advanceTimersByTimeAsync(100)
    controller.abort(new Error('cancelled'))
    await rejected
    await vi.advanceTimersByTimeAsync(5000)
    expect(server.sentAt).toEqual([0])
  })

  it('rejects a queued request when its signal aborts, and never sends it', async () => {
    const limiter = createRateLimiter()
    const server = createServer()
    const slow = async () => {
      server.sentAt.push(Date.now())
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return new Response(null)
    }
    const first = limiter.schedule('GET', '/channels/1/messages', slow)
    const controller = new AbortController()
    const second = limiter.schedule('GET', '/channels/1/messages', server.send, controller.signal)
    const rejected = expect(second).rejects.toThrow('cancelled')
    await vi.advanceTimersByTimeAsync(100)
    controller.abort(new Error('cancelled'))
    await rejected
    await vi.advanceTimersByTimeAsync(5000)
    await first
    expect(server.sentAt).toEqual([0])
  })
})
