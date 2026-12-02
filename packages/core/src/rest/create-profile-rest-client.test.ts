import { describe, expect, it, vi } from 'vitest'
import { ProfileSchema } from '../config/config-schema'
import { resolveProfile } from '../config/resolve-profile'
import { createProfileRestClient } from './create-profile-rest-client'

const send = async (profileInput: unknown, path: string) => {
  const fetch = vi.fn(
    async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response(null, { status: 204 }),
  )
  const profile = resolveProfile(ProfileSchema.parse(profileInput), {})
  await createProfileRestClient(profile, { clientVersion: '1.2.3', fetch }).request('POST', path)
  const [url, init] = fetch.mock.calls[0]
  return { url: String(url), headers: new Headers(init?.headers) }
}

describe('createProfileRestClient', () => {
  it('authenticates a bot with the Bot prefix and a DiscordBot user agent', async () => {
    const { url, headers } = await send({ type: 'bot', token: 'bot-token' }, '/users/@me')
    expect(url).toBe('https://discord.com/api/v10/users/@me')
    expect(headers.get('authorization')).toBe('Bot bot-token')
    expect(headers.get('user-agent')).toBe(
      'DiscordBot (https://github.com/otnc/discord-mcp-cli, 1.2.3)',
    )
  })

  it('authenticates a user with the bare token against its API version', async () => {
    const { url, headers } = await send({ type: 'user', token: 'user-token' }, '/users/@me')
    expect(url).toBe('https://discord.com/api/v9/users/@me')
    expect(headers.get('authorization')).toBe('user-token')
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
