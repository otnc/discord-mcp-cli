import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const USER = '223456789012345678'
const ROLE = '323456789012345678'
const PNG = 'data:image/png;base64,iVBORw0KGgo='

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns its first request. */
const sentRequest = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  const [method, path, options] = request.mock.calls[0] ?? []
  return { method, path, ...(options as { body?: unknown; reason?: string }) }
}

describe('member, role and guild fields', () => {
  it("changes another member's nickname and replaces their roles in one call", async () => {
    expect(
      await sentRequest('discord_edit_member', {
        guild_id: GUILD,
        user_id: USER,
        nick: 'Mod pick',
        roles: [ROLE],
        bypasses_verification: true,
        reason: 'cleanup',
      }),
    ).toEqual({
      method: 'PATCH',
      path: `/guilds/${GUILD}/members/${USER}`,
      body: { nick: 'Mod pick', roles: [ROLE], flags: 4 },
      reason: 'cleanup',
    })
  })

  it('clears a nickname and the verification bypass', async () => {
    const { body } = await sentRequest('discord_edit_member', {
      guild_id: GUILD,
      user_id: USER,
      nick: null,
      bypasses_verification: false,
    })
    expect(body).toEqual({ nick: null, flags: 0 })
  })

  it('lets a member pass verification when added with OAuth2', async () => {
    const { body } = await sentRequest('discord_add_guild_member', {
      guild_id: GUILD,
      user_id: USER,
      access_token: 'token',
      bypasses_verification: true,
    })
    expect(body).toMatchObject({ access_token: 'token', flags: 4 })
  })

  it('sets your own guild avatar, banner and bio without touching the nickname', async () => {
    const { body } = await sentRequest('discord_set_my_nickname', {
      guild_id: GUILD,
      avatar: PNG,
      banner: null,
      bio: 'Here to help',
    })
    expect(body).toEqual({ avatar: PNG, banner: null, bio: 'Here to help' })
  })

  it('sets and clears your own guild pronouns', async () => {
    const set = await sentRequest('discord_set_my_nickname', {
      guild_id: GUILD,
      pronouns: 'she/her',
    })
    expect(set.body).toEqual({ pronouns: 'she/her' })
    const cleared = await sentRequest('discord_set_my_nickname', {
      guild_id: GUILD,
      pronouns: null,
    })
    expect(cleared.body).toEqual({ pronouns: null })
  })

  it('gives a role gradient colors, an icon and an emoji', async () => {
    const { body } = await sentRequest('discord_edit_role', {
      guild_id: GUILD,
      role_id: ROLE,
      colors: { primary_color: 0xff0000, secondary_color: 0x0000ff },
      icon: PNG,
      unicode_emoji: '🛡️',
    })
    expect(body).toEqual({
      colors: { primary_color: 0xff0000, secondary_color: 0x0000ff },
      icon: PNG,
      unicode_emoji: '🛡️',
    })
  })

  it('changes the guild features and its discovery and home images', async () => {
    const { body } = await sentRequest('discord_edit_guild', {
      guild_id: GUILD,
      features: ['COMMUNITY', 'INVITES_DISABLED'],
      discovery_splash: PNG,
      home_header: null,
    })
    expect(body).toEqual({
      features: ['COMMUNITY', 'INVITES_DISABLED'],
      discovery_splash: PNG,
      home_header: null,
    })
  })

  it('creates a webhook with an avatar', async () => {
    const { body } = await sentRequest('discord_create_webhook', {
      channel_id: GUILD,
      name: 'deploys',
      avatar: PNG,
    })
    expect(body).toEqual({ name: 'deploys', avatar: PNG })
  })
})
