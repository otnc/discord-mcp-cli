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

/** Parses the input as the MCP server would, runs the tool, and returns its requests and result. */
const sentRequests = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (_method: string, path: string, _options?: unknown) => ({ path }))
  const result = await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return {
    requests: request.mock.calls.map(([method, path, options]) => ({
      method,
      path,
      body: (options as { body?: unknown } | undefined)?.body,
    })),
    result,
  }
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

  it('sends account fields and profile fields of a user to their own routes', async () => {
    expect(
      await sentRequests('discord_edit_profile', {
        global_name: 'Alice',
        avatar_id: '1357011390585507910',
        display_name_colors: [0xff0000, 0x00ff00],
        banner: PNG,
        theme_colors: [1, 2],
        profile_effect_id: null,
      }),
    ).toEqual({
      requests: [
        {
          method: 'PATCH',
          path: '/users/@me',
          body: {
            global_name: 'Alice',
            avatar_id: '1357011390585507910',
            display_name_colors: [0xff0000, 0x00ff00],
          },
        },
        {
          method: 'PATCH',
          path: '/users/@me/profile',
          body: { banner: PNG, theme_colors: [1, 2], profile_effect_id: null },
        },
      ],
      result: { user: { path: '/users/@me' }, profile: { path: '/users/@me/profile' } },
    })
  })

  it.each([
    ['only profile fields', { bio: null }, '/users/@me/profile'],
    ['only account fields', { global_name: null }, '/users/@me'],
  ])('sends one request for %s', async (_, input, path) => {
    const { requests } = await sentRequests('discord_edit_profile', input)
    expect(requests.map((sent) => sent.path)).toEqual([path])
  })

  it('takes exactly two theme colors', () => {
    const { input } = toolNamed('discord_edit_profile')
    expect(z.object(input).safeParse({ theme_colors: [1] }).success).toBe(false)
    expect(z.object(input).safeParse({ theme_colors: [1, 2, 3] }).success).toBe(false)
  })

  it('asks for the other profile counts and a join request profile', async () => {
    const tool = toolNamed('discord_get_user_profile')
    const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}))
    await tool.run(
      { request } as unknown as RestClient,
      z.object(tool.input).parse({
        user_id: USER,
        with_mutual_guilds: false,
        with_mutual_friends_count: true,
        join_request_id: FRIEND,
      }) as never,
      withoutGatewayStore('unused'),
    )
    expect(request).toHaveBeenCalledWith('GET', `/users/${USER}/profile`, {
      query: {
        with_mutual_guilds: false,
        with_mutual_friends_count: true,
        join_request_id: FRIEND,
      },
    })
  })

  it('lists and deletes recent avatars', async () => {
    expect(await sentRequest('discord_list_recent_avatars', {})).toMatchObject({
      method: 'GET',
      path: '/users/@me/avatars',
    })
    expect(
      await sentRequest('discord_delete_recent_avatar', { avatar_id: '1357011390585507910' }),
    ).toMatchObject({ method: 'DELETE', path: '/users/@me/avatars/1357011390585507910' })
  })

  it('sets the display name style and colors of a guild profile', async () => {
    expect(
      await sentRequest('discord_set_my_nickname', {
        guild_id: CHANNEL,
        display_name_font_id: 3,
        display_name_effect_id: 2,
      }),
    ).toEqual({
      method: 'PATCH',
      path: `/guilds/${CHANNEL}/members/@me`,
      body: { display_name_font_id: 3, display_name_effect_id: 2 },
    })
    expect(
      await sentRequest('discord_edit_guild_profile', { guild_id: CHANNEL, accent_color: null }),
    ).toEqual({
      method: 'PATCH',
      path: `/guilds/${CHANNEL}/profile/@me`,
      body: { accent_color: null },
    })
    await expect(sentRequest('discord_edit_guild_profile', { guild_id: CHANNEL })).rejects.toThrow(
      'Give at least one field to change.',
    )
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

  describe('discord_close_dm', () => {
    const close = async (type: number) => {
      const { run } = toolNamed('discord_close_dm')
      const request = vi.fn(async (method: string, ..._args: unknown[]) =>
        method === 'GET' ? { id: CHANNEL, type } : undefined,
      )
      const closed = run(
        { request } as unknown as RestClient,
        { channel_id: CHANNEL, silent: true } as never,
        withoutGatewayStore('unused'),
      )
      return { closed, request }
    }

    it.each([
      ['a DM', 1],
      ['a group DM', 3],
    ])('closes %s', async (_, type) => {
      const { closed, request } = await close(type)
      await closed
      expect(request).toHaveBeenLastCalledWith('DELETE', `/channels/${CHANNEL}`, {
        query: { silent: true },
      })
    })

    it('refuses a guild channel, which the same route would delete', async () => {
      const { closed, request } = await close(0)
      await expect(closed).rejects.toThrow('is not a DM or group DM')
      expect(request).toHaveBeenCalledTimes(1)
    })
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
