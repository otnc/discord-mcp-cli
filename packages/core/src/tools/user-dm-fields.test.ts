import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const CHANNEL = '123456789012345678'
const USER = '223456789012345678'
const FRIEND = '323456789012345678'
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
  return { method, path, body: (options as { body?: unknown } | undefined)?.body }
}

describe('user and group DM fields', () => {
  it('renames the bot and changes its avatar and banner', async () => {
    expect(
      await sentRequest('discord_edit_bot_user', { username: 'helper', avatar: PNG, banner: null }),
    ).toEqual({
      method: 'PATCH',
      path: '/users/@me',
      body: { username: 'helper', avatar: PNG, banner: null },
    })
    expect(toolNamed('discord_edit_bot_user').profileTypes).toEqual(['bot'])
  })

  it('changes the banner of a user profile', async () => {
    const { body } = await sentRequest('discord_edit_profile', { banner: PNG })
    expect(body).toEqual({ banner: PNG })
  })

  it('lets a bot start a group DM with OAuth2 access tokens and nicknames', async () => {
    expect(
      await sentRequest('discord_create_group_dm', {
        access_tokens: ['a', 'b'],
        nicks: { [USER]: 'Alice' },
      }),
    ).toEqual({
      method: 'POST',
      path: '/users/@me/channels',
      body: { access_tokens: ['a', 'b'], nicks: { [USER]: 'Alice' } },
    })
  })

  it.each([
    ['both recipients and access_tokens', { recipients: [USER, FRIEND], access_tokens: ['a'] }],
    ['neither', {}],
  ])('refuses a group DM with %s', async (_, input) => {
    await expect(sentRequest('discord_create_group_dm', input)).rejects.toThrow(
      'Give recipients or access_tokens',
    )
  })

  it('lets a bot add someone to a group DM with their access token and a nickname', async () => {
    const { body } = await sentRequest('discord_add_group_dm_recipient', {
      channel_id: CHANNEL,
      user_id: USER,
      access_token: 'a',
      nick: 'Alice',
    })
    expect(body).toEqual({ access_token: 'a', nick: 'Alice' })
  })
})
