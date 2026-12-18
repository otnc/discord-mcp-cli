import { describe, expect, it, vi } from 'vitest'
import { resolveUserClientHeaders } from './resolve-user-client-headers'

const MINUTE = 60_000

/** Answers the lookups with what `upstream` holds at the time, and counts the login page fetches. */
const setUp = async () => {
  const clock = { now: 0 }
  const upstream = { buildNumber: 1, chromeMajorVersion: 150, cookie: 'a=1', down: false }
  const fetch = vi.fn(async (url: string | URL | Request) => {
    if (upstream.down) return new Response('', { status: 503 })
    if (String(url) === 'https://discord.com/login') {
      return new Response(`{"BUILD_NUMBER":"${upstream.buildNumber}"}`, {
        headers: { 'Set-Cookie': `${upstream.cookie}; Path=/` },
      })
    }
    return Response.json({ versions: [{ version: `${upstream.chromeMajorVersion}.0.1.2` }] })
  })
  const loginPageFetches = () =>
    fetch.mock.calls.filter(([url]) => String(url) === 'https://discord.com/login').length
  const { userClientHeaders } = await resolveUserClientHeaders(fetch, { now: () => clock.now })
  const sent = async () => {
    const { headers, superProperties } = await userClientHeaders()
    return {
      buildNumber: superProperties.client_build_number,
      userAgent: headers['User-Agent'],
      cookie: headers.Cookie,
    }
  }
  return { clock, upstream, loginPageFetches, userClientHeaders, sent }
}

describe('resolveUserClientHeaders', () => {
  it('keeps the looked up values for 30 minutes, then looks them up again', async () => {
    const { clock, upstream, loginPageFetches, sent } = await setUp()
    Object.assign(upstream, { buildNumber: 2, chromeMajorVersion: 151, cookie: 'a=2' })
    clock.now = 30 * MINUTE - 1
    expect(await sent()).toEqual({
      buildNumber: 1,
      userAgent: expect.stringContaining('Chrome/150.0.0.0'),
      cookie: 'a=1',
    })
    expect(loginPageFetches()).toBe(1)
    clock.now = 30 * MINUTE
    expect(await sent()).toEqual({
      buildNumber: 2,
      userAgent: expect.stringContaining('Chrome/151.0.0.0'),
      cookie: 'a=2',
    })
    expect(loginPageFetches()).toBe(2)
  })

  it('looks up once for callers that come while a lookup is running', async () => {
    const { clock, loginPageFetches, userClientHeaders } = await setUp()
    clock.now = 30 * MINUTE
    await Promise.all([userClientHeaders(), userClientHeaders(), userClientHeaders()])
    expect(loginPageFetches()).toBe(2)
  })

  it('keeps the values from before when a later lookup fails', async () => {
    const { clock, upstream, sent } = await setUp()
    upstream.down = true
    clock.now = 30 * MINUTE
    expect(await sent()).toEqual({
      buildNumber: 1,
      userAgent: expect.stringContaining('Chrome/150.0.0.0'),
      cookie: 'a=1',
    })
  })
})
