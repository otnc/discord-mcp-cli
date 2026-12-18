import desktopUserAgents from 'top-user-agents/desktop'
import { describe, expect, it, vi } from 'vitest'
import { ProfileSchema } from '../config/config-schema'
import { resolveProfile } from '../config/resolve-profile'
import { launchSignatureFrom } from '../user-client/launch-signature-from'
import { newestListedChromeMajorVersion } from '../user-client/newest-listed-chrome-major-version'
import { createProfileRestClient } from './create-profile-rest-client'

/** Answers the client lookups and records every Discord API request. */
const createFetch = (lookupsSucceed: boolean) =>
  vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const href = String(url)
    if (href === 'https://discord.com/login') {
      return lookupsSucceed
        ? new Response('<script>window.GLOBAL_ENV = {"BUILD_NUMBER":"684718"}</script>')
        : new Response('', { status: 503 })
    }
    if (href.startsWith('https://versionhistory.googleapis.com/')) {
      return lookupsSucceed
        ? Response.json({ versions: [{ version: '160.0.1.2' }] })
        : new Response('', { status: 503 })
    }
    return new Response(null, { status: 204 })
  })

const decodeSuperProperties = (headers: Headers) =>
  JSON.parse(Buffer.from(headers.get('x-super-properties') ?? '', 'base64').toString())

const send = async (profileInput: unknown, path: string, lookupsSucceed = true) => {
  const fetch = createFetch(lookupsSucceed)
  const profile = resolveProfile(ProfileSchema.parse(profileInput), {})
  const { rest, warnings } = await createProfileRestClient(profile, {
    clientVersion: '1.2.3',
    fetch,
  })
  await rest.request('POST', path)
  const [url, init] = fetch.mock.calls.at(-1) ?? []
  return { url: String(url), headers: new Headers(init?.headers), warnings }
}

describe('createProfileRestClient', () => {
  it('authenticates a bot with the Bot prefix and a DiscordBot user agent', async () => {
    const { url, headers, warnings } = await send({ type: 'bot', token: 'bot-token' }, '/users/@me')
    expect(url).toBe('https://discord.com/api/v10/users/@me')
    expect(headers.get('authorization')).toBe('Bot bot-token')
    expect(headers.get('user-agent')).toBe(
      'DiscordBot (https://github.com/otnc/discord-mcp-cli, 1.2.3)',
    )
    expect(warnings).toEqual([])
  })

  it('authenticates an OAuth2 access token with the Bearer prefix', async () => {
    const { url, headers } = await send({ type: 'oauth', token: 'access-token' }, '/oauth2/@me')
    expect(url).toBe('https://discord.com/api/v10/oauth2/@me')
    expect(headers.get('authorization')).toBe('Bearer access-token')
  })

  it('authenticates a user with the bare token and the web client headers', async () => {
    const { url, headers, warnings } = await send(
      { type: 'user', token: 'user-token' },
      '/users/@me',
    )
    expect(url).toBe('https://discord.com/api/v9/users/@me')
    expect(headers.get('authorization')).toBe('user-token')
    expect(headers.get('user-agent')).toContain('Chrome/160.0.0.0')
    const superProperties = decodeSuperProperties(headers)
    expect(superProperties).toMatchObject({
      client_build_number: 684718,
      browser_version: '160.0.0.0',
    })
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    const launchIds = [
      superProperties.client_launch_id,
      superProperties.launch_signature,
      superProperties.client_heartbeat_session_id,
    ]
    for (const id of launchIds) expect(id).toMatch(uuid)
    expect(new Set(launchIds).size).toBe(3)
    expect(headers.get('x-discord-timezone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(warnings).toEqual([])
  })

  it('sends a launch signature that reports no client mods', async () => {
    const { headers } = await send({ type: 'user', token: 'user-token' }, '/users/@me')
    const { launch_signature } = decodeSuperProperties(headers)
    expect(launchSignatureFrom(launch_signature)).toBe(launch_signature)
  })

  it('replaces only the heartbeat session ID after 30 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const fetch = createFetch(true)
      const profile = resolveProfile(ProfileSchema.parse({ type: 'user', token: 't' }), {})
      const { rest, userClientHeaders } = await createProfileRestClient(profile, {
        clientVersion: '1.2.3',
        fetch,
      })
      const sentSuperProperties = async () => {
        await rest.request('GET', '/users/@me')
        return decodeSuperProperties(new Headers(fetch.mock.calls.at(-1)?.[1]?.headers))
      }
      const first = await sentSuperProperties()
      vi.advanceTimersByTime(30 * 60_000)
      const second = await sentSuperProperties()
      expect(second.client_heartbeat_session_id).not.toBe(first.client_heartbeat_session_id)
      expect(second.client_launch_id).toBe(first.client_launch_id)
      expect(second.launch_signature).toBe(first.launch_signature)
      expect((await userClientHeaders?.())?.superProperties).toEqual(second)
    } finally {
      vi.useRealTimers()
    }
  })

  it('still creates a user client when the lookups fail, and reports why', async () => {
    const { headers, warnings } = await send(
      { type: 'user', token: 'user-token' },
      '/users/@me',
      false,
    )
    expect(headers.get('authorization')).toBe('user-token')
    const listedMajor = newestListedChromeMajorVersion(desktopUserAgents)
    expect(headers.get('user-agent')).toContain(`Chrome/${listedMajor}.0.0.0`)
    expect(warnings).toEqual([
      expect.stringMatching(/^Sending requests without a client build number: .*503/),
      expect.stringMatching(new RegExp(`^Using Chrome ${listedMajor} in the user agent: .*503`)),
    ])
  })

  it('uses the configured API version', async () => {
    const { url } = await send({ type: 'bot', token: 't', apiVersion: 9 }, '/users/@me')
    expect(url).toBe('https://discord.com/api/v9/users/@me')
  })

  it('sends webhook requests to the unversioned webhook URL without Authorization', async () => {
    const { url, headers } = await send(
      { type: 'webhook', url: 'https://discord.com/api/v10/webhooks/42/hook-token' },
      '?wait=true',
    )
    expect(url).toBe('https://discord.com/api/webhooks/42/hook-token?wait=true')
    expect(headers.has('authorization')).toBe(false)
  })
})
