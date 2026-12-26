import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { TOOLSETS } from './toolsets'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const USER = '223456789012345678'
const CHANNEL = '323456789012345678'

const runTool = async (name: string, input: Record<string, unknown>, response: unknown = []) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (): Promise<unknown> => response)
  const result = await tool.run(
    { request } as unknown as RestClient,
    input as never,
    withoutGatewayStore('unused'),
  )
  return { call: request.mock.calls[0] as unknown[] | undefined, result }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('allTools', () => {
  it('has unique names, and every toolset has tools', () => {
    const names = allTools.map((tool) => tool.name)
    expect(new Set(names).size).toBe(names.length)
    for (const toolset of TOOLSETS) {
      expect(allTools.some((tool) => tool.toolset === toolset)).toBe(true)
    }
  })

  it('gives every tool its own CLI command in lowercase words', () => {
    const commands = allTools.map((tool) => tool.command.join(' '))
    expect(new Set(commands).size).toBe(commands.length)
    for (const word of allTools.flatMap((tool) => tool.command)) {
      expect(word).toMatch(/^[a-z]+(?:-[a-z]+)*$/)
    }
  })

  it('times a member out until the given minutes from now, and lifts it with 0', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') })
    const { call } = await runTool('discord_timeout_member', {
      guild_id: GUILD,
      user_id: USER,
      minutes: 90,
      reason: 'spam',
    })
    expect(call).toEqual([
      'PATCH',
      `/guilds/${GUILD}/members/${USER}`,
      { body: { communication_disabled_until: '2026-01-01T01:30:00.000Z' }, reason: 'spam' },
    ])
    const { call: lift } = await runTool('discord_timeout_member', {
      guild_id: GUILD,
      user_id: USER,
      minutes: 0,
    })
    expect(lift?.[2]).toEqual({ body: { communication_disabled_until: null } })
  })

  it('bulk deletes by sending the IDs as messages', async () => {
    const { call } = await runTool('discord_bulk_delete_messages', {
      channel_id: CHANNEL,
      message_ids: [GUILD, USER],
    })
    expect(call).toEqual([
      'POST',
      `/channels/${CHANNEL}/messages/bulk-delete`,
      { body: { messages: [GUILD, USER] } },
    ])
  })

  it('creates a text channel unless another type is named', async () => {
    const { call: text } = await runTool('discord_create_channel', { guild_id: GUILD, name: 'a' })
    expect(text?.[2]).toEqual({ body: { name: 'a', type: 0 } })
    const { call: forum } = await runTool('discord_create_channel', {
      guild_id: GUILD,
      name: 'a',
      type: 'forum',
    })
    expect(forum?.[2]).toEqual({ body: { name: 'a', type: 15 } })
  })

  it('maps the permission overwrite target to its type number', async () => {
    const { call } = await runTool('discord_set_channel_permissions', {
      channel_id: CHANNEL,
      target_id: USER,
      target_type: 'member',
      deny: '2048',
    })
    expect(call).toEqual([
      'PUT',
      `/channels/${CHANNEL}/permissions/${USER}`,
      { body: { type: 1, deny: '2048' } },
    ])
  })

  it('leaves webhook tokens and URLs out of a listing', async () => {
    const { result } = await runTool('discord_list_webhooks', { channel_id: CHANNEL }, [
      {
        id: '1',
        name: 'deploy',
        token: 'secret',
        url: 'https://discord.com/api/webhooks/1/secret',
      },
    ])
    expect(result).toEqual([{ id: '1', name: 'deploy' }])
  })

  it.each([
    ['discord_list_webhooks', {}],
    ['discord_list_webhooks', { channel_id: CHANNEL, guild_id: GUILD }],
    ['discord_list_invites', {}],
  ])('%s needs exactly one of channel_id and guild_id', async (name, input) => {
    await expect(runTool(name, input)).rejects.toThrow('Give either channel_id or guild_id.')
  })

  it('schedules an external event with its location', async () => {
    const { call } = await runTool('discord_create_event', {
      guild_id: GUILD,
      name: 'Meetup',
      kind: 'external',
      start_time: '2026-02-01T10:00:00Z',
      end_time: '2026-02-01T12:00:00Z',
      location: 'Tokyo',
    })
    expect(call).toEqual([
      'POST',
      `/guilds/${GUILD}/scheduled-events`,
      {
        body: {
          name: 'Meetup',
          entity_type: 3,
          privacy_level: 2,
          scheduled_start_time: '2026-02-01T10:00:00Z',
          scheduled_end_time: '2026-02-01T12:00:00Z',
          entity_metadata: { location: 'Tokyo' },
        },
      },
    ])
  })

  it('uploads an emoji from a data URI', async () => {
    const image = 'data:image/png;base64,iVBORw0KGgo='
    const { call } = await runTool('discord_create_emoji', {
      guild_id: GUILD,
      name: 'party_cat',
      image,
      reason: 'new emoji',
    })
    expect(call).toEqual([
      'POST',
      `/guilds/${GUILD}/emojis`,
      { body: { name: 'party_cat', image }, reason: 'new emoji' },
    ])
  })

  it('creates an automod rule with the event and trigger as their type numbers', async () => {
    const { call } = await runTool('discord_create_automod_rule', {
      guild_id: GUILD,
      name: 'No invites',
      trigger_type: 'keyword',
      trigger_metadata: { keyword_filter: ['discord.gg'] },
      actions: [{ type: 1 }],
    })
    expect(call).toEqual([
      'POST',
      `/guilds/${GUILD}/auto-moderation/rules`,
      {
        body: {
          name: 'No invites',
          event_type: 1,
          trigger_type: 1,
          trigger_metadata: { keyword_filter: ['discord.gg'] },
          actions: [{ type: 1 }],
        },
      },
    ])
  })

  it('reads your own voice state unless a user is named', async () => {
    const { call: own } = await runTool('discord_get_voice_state', { guild_id: GUILD })
    expect(own?.[1]).toBe(`/guilds/${GUILD}/voice-states/@me`)
    const { call: member } = await runTool('discord_get_voice_state', {
      guild_id: GUILD,
      user_id: USER,
    })
    expect(member?.[1]).toBe(`/guilds/${GUILD}/voice-states/${USER}`)
  })

  it('moves a member to a voice channel, or disconnects them', async () => {
    const { call: move } = await runTool('discord_edit_member_voice', {
      guild_id: GUILD,
      user_id: USER,
      channel_id: CHANNEL,
      mute: true,
    })
    expect(move).toEqual([
      'PATCH',
      `/guilds/${GUILD}/members/${USER}`,
      { body: { channel_id: CHANNEL, mute: true } },
    ])
    const { call: disconnect } = await runTool('discord_edit_member_voice', {
      guild_id: GUILD,
      user_id: USER,
      disconnect: true,
    })
    expect(disconnect?.[2]).toEqual({ body: { channel_id: null } })
  })

  it.each([
    [{}, 'Give channel_id, disconnect, mute or deaf.'],
    [{ channel_id: CHANNEL, disconnect: true }, 'Give either channel_id or disconnect, not both.'],
  ])(
    'refuses a voice edit that changes nothing or contradicts itself: %j',
    async (input, message) => {
      await expect(
        runTool('discord_edit_member_voice', { guild_id: GUILD, user_id: USER, ...input }),
      ).rejects.toThrow(message)
    },
  )

  it('raises your hand on a stage with the current time, and lowers it with null', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') })
    const { call: raise } = await runTool('discord_edit_stage_voice_state', {
      guild_id: GUILD,
      channel_id: CHANNEL,
      request_to_speak: true,
    })
    expect(raise).toEqual([
      'PATCH',
      `/guilds/${GUILD}/voice-states/@me`,
      {
        body: { channel_id: CHANNEL, request_to_speak_timestamp: '2026-01-01T00:00:00.000Z' },
      },
    ])
    const { call: lower } = await runTool('discord_edit_stage_voice_state', {
      guild_id: GUILD,
      channel_id: CHANNEL,
      request_to_speak: false,
    })
    expect(lower?.[2]).toEqual({ body: { channel_id: CHANNEL, request_to_speak_timestamp: null } })
  })

  it('invites another member to speak on a stage, but cannot raise their hand', async () => {
    const { call } = await runTool('discord_edit_stage_voice_state', {
      guild_id: GUILD,
      channel_id: CHANNEL,
      user_id: USER,
      suppress: false,
    })
    expect(call).toEqual([
      'PATCH',
      `/guilds/${GUILD}/voice-states/${USER}`,
      { body: { channel_id: CHANNEL, suppress: false } },
    ])
    await expect(
      runTool('discord_edit_stage_voice_state', {
        guild_id: GUILD,
        channel_id: CHANNEL,
        user_id: USER,
        request_to_speak: true,
      }),
    ).rejects.toThrow('request_to_speak works only for yourself; leave out user_id.')
  })

  it('filters the audit log by the given fields', async () => {
    const { call } = await runTool('discord_get_audit_log', {
      guild_id: GUILD,
      user_id: USER,
      action_type: 22,
      limit: 10,
    })
    expect(call).toEqual([
      'GET',
      `/guilds/${GUILD}/audit-logs`,
      { query: { user_id: USER, action_type: 22, limit: 10 } },
    ])
  })

  it.each([
    ['MEMBER_BAN_ADD', 22],
    ['CHANNEL_POSITION_UPDATE', 16],
    ['ROLE_POSITION_UPDATE', 33],
    [999, 999],
  ] as const)('sends audit event %s as %i', async (event, code) => {
    const { call } = await runTool('discord_get_audit_log', {
      guild_id: GUILD,
      action_type: event,
    })
    expect(call).toEqual(['GET', `/guilds/${GUILD}/audit-logs`, { query: { action_type: code } }])
  })

  it('blocks a user with relationship type 2, and befriends with no type', async () => {
    const { call: block } = await runTool('discord_block_user', { user_id: USER })
    expect(block).toEqual(['PUT', `/users/@me/relationships/${USER}`, { body: { type: 2 } }])
    const { call: add } = await runTool('discord_add_friend', { user_id: USER })
    expect(add).toEqual(['PUT', `/users/@me/relationships/${USER}`, { body: {} }])
  })

  it('sends a note and the stranger consent with a friend request', async () => {
    const { call: byName } = await runTool('discord_send_friend_request', {
      username: 'wumpus',
      note: 'from the meetup',
    })
    expect(byName).toEqual([
      'POST',
      '/users/@me/relationships',
      { body: { username: 'wumpus', note: 'from the meetup' } },
    ])
    const { call: byId } = await runTool('discord_add_friend', {
      user_id: USER,
      note: null,
      confirm_stranger_request: true,
      from_friend_suggestion: true,
    })
    expect(byId).toEqual([
      'PUT',
      `/users/@me/relationships/${USER}`,
      { body: { note: null, confirm_stranger_request: true, from_friend_suggestion: true } },
    ])
  })

  it('ignores and unignores a user on the ignore route', async () => {
    const { call: ignore } = await runTool('discord_ignore_user', { user_id: USER })
    expect(ignore).toEqual(['PUT', `/users/@me/relationships/${USER}/ignore`])
    const { call: unignore } = await runTool('discord_unignore_user', { user_id: USER })
    expect(unignore).toEqual(['DELETE', `/users/@me/relationships/${USER}/ignore`])
  })

  it('accepts a message request with the ACCEPTED consent status', async () => {
    const { call } = await runTool('discord_accept_message_request', { channel_id: CHANNEL })
    expect(call).toEqual([
      'PUT',
      `/channels/${CHANNEL}/recipients/@me`,
      { body: { consent_status: 2 } },
    ])
  })

  it('mutes a guild for the given minutes, with the notification level as its number', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') })
    const { call } = await runTool('discord_edit_guild_notifications', {
      guild_id: GUILD,
      muted: true,
      mute_minutes: 60,
      notifications: 'mentions',
    })
    expect(call).toEqual([
      'PATCH',
      `/users/@me/guilds/${GUILD}/settings`,
      {
        body: {
          muted: true,
          mute_config: { selected_time_window: 3600, end_time: '2026-01-01T01:00:00.000Z' },
          message_notifications: 1,
        },
      },
    ])
  })

  it('mutes a guild until unmuted when no minutes are given', async () => {
    const { call } = await runTool('discord_edit_guild_notifications', {
      guild_id: GUILD,
      muted: true,
    })
    expect(call?.[2]).toEqual({
      body: { muted: true, mute_config: { selected_time_window: -1, end_time: null } },
    })
  })

  it.each([
    [
      'discord_edit_guild_notifications',
      { guild_id: GUILD, mute_minutes: 5 },
      'mute_minutes needs muted: true.',
    ],
    ['discord_edit_profile', {}, 'Give at least one field to change.'],
  ])('%s refuses input that cannot work: %j', async (name, input, message) => {
    await expect(runTool(name, input)).rejects.toThrow(message)
  })

  it('approves and rejects join requests with the action Discord expects', async () => {
    const request = { guild_id: GUILD, request_id: USER }
    const { call: approve } = await runTool('discord_approve_join_request', request)
    expect(approve).toEqual([
      'PATCH',
      `/guilds/${GUILD}/requests/${USER}`,
      { body: { action: 'APPROVED' } },
    ])
    const { call: reject } = await runTool('discord_reject_join_request', {
      ...request,
      rejection_reason: 'No answers',
    })
    expect(reject?.[2]).toEqual({ body: { action: 'REJECTED', rejection_reason: 'No answers' } })
  })

  it('marks a channel read up to a message with no ack token', async () => {
    const { call } = await runTool('discord_mark_read', { channel_id: CHANNEL, message_id: USER })
    expect(call).toEqual([
      'POST',
      `/channels/${CHANNEL}/messages/${USER}/ack`,
      { body: { token: null } },
    ])
    const { call: withLastViewed } = await runTool('discord_mark_read', {
      channel_id: CHANNEL,
      message_id: USER,
      last_viewed: 4017,
    })
    expect(withLastViewed?.[2]).toEqual({ body: { token: null, last_viewed: 4017 } })
  })

  it('marks a channel unread with a manual ack and its mention count', async () => {
    const { call } = await runTool('discord_mark_unread', {
      channel_id: CHANNEL,
      message_id: USER,
      mention_count: 2,
      last_viewed: 4017,
    })
    expect(call).toEqual([
      'POST',
      `/channels/${CHANNEL}/messages/${USER}/ack`,
      { body: { token: null, manual: true, mention_count: 2, last_viewed: 4017 } },
    ])
    const { call: bare } = await runTool('discord_mark_unread', {
      channel_id: CHANNEL,
      message_id: USER,
    })
    expect(bare?.[2]).toEqual({ body: { token: null, manual: true } })
  })

  it('asks a person before any billing, gift or quest tool changes something', () => {
    const unconfirmed = allTools
      .filter((tool) => ['user-billing', 'user-gifts', 'user-quests'].includes(tool.toolset))
      .filter((tool) => tool.access !== 'read' && tool.confirmation === undefined)
      .map((tool) => tool.name)
    expect(unconfirmed).toEqual([])
  })

  it('boosts a guild with the given slots, and says how many it applies', async () => {
    const input = { guild_id: GUILD, slot_ids: [USER, CHANNEL] }
    const { call } = await runTool('discord_boost_guild', input)
    expect(call).toEqual([
      'PUT',
      `/guilds/${GUILD}/premium/subscriptions`,
      { body: { user_premium_guild_subscription_slot_ids: [USER, CHANNEL] } },
    ])
    const tool = allTools.find((candidate) => candidate.name === 'discord_boost_guild')
    expect(tool?.confirmation?.(input as never)).toBe(`Apply 2 boosts to guild ${GUILD}?`)
  })

  it('claims a quest reward from the quest card for the chosen platform', async () => {
    const { call } = await runTool('discord_claim_quest_reward', {
      quest_id: GUILD,
      platform: 'xbox',
    })
    expect(call).toEqual([
      'POST',
      `/quests/${GUILD}/claim-reward`,
      { body: { location: 2, platform: 1 } },
    ])
  })

  it('dismisses a quest from every place that allows it by default, and returns the last status', async () => {
    const tool = allTools.find((candidate) => candidate.name === 'discord_dismiss_quest')
    if (!tool) throw new Error('No tool discord_dismiss_quest')
    const request = vi.fn(async (_method: string, path: string) => ({ path }))
    const result = await tool.run(
      { request } as unknown as RestClient,
      { quest_id: GUILD } as never,
      withoutGatewayStore('unused'),
    )
    expect(request.mock.calls.map(([method, path]) => `${method} ${path}`)).toEqual(
      [0, 1, 4, 5, 10, 13].map(
        (area) => `POST /quests/${GUILD}/dismissible-content/${area}/dismiss`,
      ),
    )
    expect(result).toEqual({ path: `/quests/${GUILD}/dismissible-content/13/dismiss` })
  })

  it('dismisses a quest only from the places given, after asking a person', async () => {
    const { call } = await runTool('discord_dismiss_quest', {
      quest_id: GUILD,
      areas: ['active_now'],
    })
    expect(call).toEqual(['POST', `/quests/${GUILD}/dismissible-content/4/dismiss`])
    const tool = allTools.find((candidate) => candidate.name === 'discord_dismiss_quest')
    expect(tool?.confirmation?.({ quest_id: GUILD, areas: ['active_now'] } as never)).toBe(
      `Stop showing quest ${GUILD} in active_now?`,
    )
    expect(tool?.confirmation?.({ quest_id: GUILD } as never)).toBe(
      `Stop showing quest ${GUILD} everywhere it can be dismissed?`,
    )
  })

  it.each([
    [{ kind: 'external', location: 'Tokyo' }, 'An external event needs location and end_time.'],
    [{ kind: 'voice' }, 'A voice event needs channel_id.'],
  ])('refuses an event without what its kind needs: %j', async (event, message) => {
    await expect(
      runTool('discord_create_event', {
        guild_id: GUILD,
        name: 'x',
        start_time: '2026-02-01T10:00:00Z',
        ...event,
      }),
    ).rejects.toThrow(message)
  })

  it.each([
    ['discord_list_archived_threads', { channel_id: CHANNEL }],
    ['discord_list_my_archived_threads', { channel_id: CHANNEL }],
  ])('pages %s by at least 2 threads, since Discord refuses a limit of 1', (name, input) => {
    const tool = allTools.find((candidate) => candidate.name === name)
    if (!tool) throw new Error(`No tool ${name}`)
    const schema = z.object(tool.input)
    expect(schema.safeParse({ ...input, limit: 1 }).success).toBe(false)
    expect(schema.safeParse({ ...input, limit: 2 }).success).toBe(true)
  })

  it('takes a guild description of up to 300 characters', () => {
    const tool = allTools.find((candidate) => candidate.name === 'discord_edit_guild')
    if (!tool) throw new Error('No tool discord_edit_guild')
    const schema = z.object(tool.input)
    expect(schema.safeParse({ guild_id: GUILD, description: 'a'.repeat(300) }).success).toBe(true)
    expect(schema.safeParse({ guild_id: GUILD, description: 'a'.repeat(301) }).success).toBe(false)
  })
})
