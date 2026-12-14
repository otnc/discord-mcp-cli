import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const ROLE = '323456789012345678'
const TAG = '423456789012345678'

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns each request it sends. */
const sentRequests = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls.map(([method, path, options]) => ({
    method,
    path,
    body: (options as { body?: unknown } | undefined)?.body,
  }))
}

const sentBody = async (name: string, input: Record<string, unknown>) =>
  (await sentRequests(name, input))[0]?.body

describe('channel settings', () => {
  it('creates a private channel by overwriting the permissions of @everyone', async () => {
    expect(
      await sentBody('discord_create_channel', {
        guild_id: GUILD,
        name: 'staff',
        permission_overwrites: [
          { id: GUILD, type: 'role', deny: '1024' },
          { id: ROLE, type: 'role', allow: '1024' },
        ],
      }),
    ).toMatchObject({
      permission_overwrites: [
        { id: GUILD, type: 0, deny: '1024' },
        { id: ROLE, type: 0, allow: '1024' },
      ],
    })
  })

  it('sends the voice and forum settings by the values Discord reads', async () => {
    expect(
      await sentBody('discord_create_channel', {
        guild_id: GUILD,
        name: 'ideas',
        type: 'forum',
        available_tags: [{ name: 'bug', emoji_name: '🐛', moderated: true }],
        default_reaction_emoji: { emoji_name: '👍' },
        default_sort_order: 'creation_date',
        default_forum_layout: 'gallery',
        default_tag_setting: 'match_all',
        default_auto_archive_duration: 10080,
        default_thread_rate_limit_per_user: 30,
      }),
    ).toEqual({
      name: 'ideas',
      type: 15,
      available_tags: [{ name: 'bug', emoji_name: '🐛', moderated: true }],
      default_reaction_emoji: { emoji_name: '👍' },
      default_sort_order: 1,
      default_forum_layout: 2,
      default_tag_setting: 'match_all',
      default_auto_archive_duration: 10080,
      default_thread_rate_limit_per_user: 30,
    })
    expect(
      await sentBody('discord_edit_channel', {
        channel_id: CHANNEL,
        bitrate: 96000,
        user_limit: 10,
        rtc_region: null,
        video_quality_mode: 'full',
      }),
    ).toEqual({ bitrate: 96000, user_limit: 10, rtc_region: null, video_quality_mode: 2 })
  })

  it('archives and locks a thread, and requires tags in a forum, through edit', async () => {
    expect(
      await sentBody('discord_edit_channel', {
        channel_id: CHANNEL,
        archived: true,
        locked: true,
        applied_tags: [TAG],
      }),
    ).toEqual({ archived: true, locked: true, applied_tags: [TAG] })
    expect(
      await sentBody('discord_edit_channel', { channel_id: CHANNEL, flags: ['REQUIRE_TAG'] }),
    ).toEqual({ flags: 16 })
  })

  it('converts a text channel to an announcement channel', async () => {
    expect(
      await sentBody('discord_edit_channel', { channel_id: CHANNEL, type: 'announcement' }),
    ).toEqual({ type: 5 })
  })

  it('refuses a type that an existing channel cannot change to', () => {
    expect(
      z.object(toolNamed('discord_edit_channel').input).safeParse({
        channel_id: CHANNEL,
        type: 'voice',
      }).success,
    ).toBe(false)
  })

  it('sets slowmode on every kind of new thread and invitable on private ones', async () => {
    const created = await Promise.all([
      sentBody('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'a',
        private: true,
        invitable: false,
        rate_limit_per_user: 10,
      }),
      sentBody('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'b',
        message_id: TAG,
        rate_limit_per_user: 10,
      }),
      sentBody('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'c',
        content: 'post',
        rate_limit_per_user: 10,
      }),
    ])
    expect(created).toEqual([
      expect.objectContaining({ type: 12, invitable: false, rate_limit_per_user: 10 }),
      expect.objectContaining({ rate_limit_per_user: 10 }),
      expect.objectContaining({ rate_limit_per_user: 10 }),
    ])
  })

  it('refuses invitable for a thread that is not private', async () => {
    await expect(
      sentBody('discord_create_thread', { channel_id: CHANNEL, name: 'a', invitable: false }),
    ).rejects.toThrow('invitable needs private')
  })
})
