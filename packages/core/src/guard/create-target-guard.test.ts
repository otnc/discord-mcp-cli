import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from '../rest/rest-client'
import { createTargetGuard } from './create-target-guard'

const GUILD = '100000000000000001'
const OTHER_GUILD = '100000000000000002'
const CATEGORY = '200000000000000001'
const CHANNEL = '200000000000000002'
const THREAD = '200000000000000003'
const OTHER_CHANNEL = '200000000000000004'
const DM = '200000000000000005'

const CHANNELS: Record<string, { guild_id?: string; parent_id?: string | null }> = {
  [CATEGORY]: { guild_id: GUILD, parent_id: null },
  [CHANNEL]: { guild_id: GUILD, parent_id: CATEGORY },
  [THREAD]: { guild_id: GUILD, parent_id: CHANNEL },
  [OTHER_CHANNEL]: { guild_id: OTHER_GUILD, parent_id: null },
  [DM]: {},
}

const createRest = () => {
  const request = vi.fn(async (_method: string, path: string): Promise<unknown> => {
    const [, resource, id] = path.split('/')
    if (resource === 'channels') return { id, ...CHANNELS[id] }
    if (resource === 'webhooks') return { id, guild_id: GUILD, channel_id: CHANNEL }
    if (resource === 'invites')
      return { code: id, guild: { id: OTHER_GUILD }, channel: { id: OTHER_CHANNEL } }
    throw new Error(`Unexpected ${path}`)
  })
  return { rest: { request } as unknown as RestClient, request }
}

const guardWith = (allowlist: { guilds?: string[]; channels?: string[] }) =>
  createTargetGuard({
    guilds: allowlist.guilds && new Set(allowlist.guilds),
    channels: allowlist.channels && new Set(allowlist.channels),
  })

describe('createTargetGuard', () => {
  it('allows everything without a request when no allowlist is set', async () => {
    const { rest, request } = createRest()
    await guardWith({}).check(rest, 'discord_send_message', { channel_id: OTHER_CHANNEL })
    expect(request).not.toHaveBeenCalled()
  })

  it('checks a guild argument against the allowed guilds', async () => {
    const { rest } = createRest()
    const guard = guardWith({ guilds: [GUILD] })
    await guard.check(rest, 'discord_get_guild', { guild_id: GUILD })
    await expect(guard.check(rest, 'discord_get_guild', { guild_id: OTHER_GUILD })).rejects.toThrow(
      `Guild ${OTHER_GUILD} is not in the allowed guilds.`,
    )
  })

  it('looks up the guild of a channel once and refuses channels elsewhere', async () => {
    const { rest, request } = createRest()
    const guard = guardWith({ guilds: [GUILD] })
    await guard.check(rest, 'discord_get_messages', { channel_id: CHANNEL })
    await guard.check(rest, 'discord_send_message', { channel_id: CHANNEL })
    expect(request).toHaveBeenCalledTimes(1)
    await expect(
      guard.check(rest, 'discord_send_message', { channel_id: OTHER_CHANNEL }),
    ).rejects.toThrow(`Channel ${OTHER_CHANNEL} is outside the allowed guilds and channels.`)
  })

  it('refuses DM channels when only guilds are allowed', async () => {
    const { rest } = createRest()
    await expect(
      guardWith({ guilds: [GUILD] }).check(rest, 'discord_send_message', { channel_id: DM }),
    ).rejects.toThrow(`Channel ${DM} is outside`)
  })

  it.each([
    ['the channel itself', [CHANNEL], CHANNEL],
    ['a thread of an allowed channel', [CHANNEL], THREAD],
    ['a channel in an allowed category', [CATEGORY], CHANNEL],
    ['a thread under an allowed category', [CATEGORY], THREAD],
  ])('allows %s', async (_case, channels, target) => {
    const { rest } = createRest()
    await guardWith({ channels }).check(rest, 'discord_get_messages', { channel_id: target })
  })

  it('refuses a channel that is not allowed, even in an allowed guild', async () => {
    const { rest } = createRest()
    const guard = guardWith({ guilds: [GUILD], channels: [THREAD] })
    await expect(
      guard.check(rest, 'discord_get_messages', { channel_id: CHANNEL }),
    ).rejects.toThrow(`Channel ${CHANNEL} is outside`)
  })

  it('checks the thread_id argument like a channel', async () => {
    const { rest } = createRest()
    await expect(
      guardWith({ channels: [CHANNEL] }).check(rest, 'discord_join_thread', {
        thread_id: OTHER_CHANNEL,
      }),
    ).rejects.toThrow(`Channel ${OTHER_CHANNEL} is outside`)
  })

  it('resolves webhooks and invites to their channel', async () => {
    const { rest } = createRest()
    const guard = guardWith({ guilds: [GUILD] })
    await guard.check(rest, 'discord_delete_webhook', { webhook_id: '300000000000000001' })
    await expect(guard.check(rest, 'discord_delete_invite', { code: 'abc' })).rejects.toThrow(
      `Channel ${OTHER_CHANNEL} is outside`,
    )
  })

  it('checks the target of a raw REST path, and refuses paths with no guild or channel', async () => {
    const { rest } = createRest()
    const guard = guardWith({ guilds: [GUILD] })
    await guard.check(rest, 'discord_rest', {
      method: 'GET',
      path: `/channels/${CHANNEL}/messages`,
    })
    await expect(
      guard.check(rest, 'discord_rest', { method: 'GET', path: `/guilds/${OTHER_GUILD}/roles` }),
    ).rejects.toThrow(`Guild ${OTHER_GUILD} is not in the allowed guilds.`)
    await expect(
      guard.check(rest, 'discord_rest', {
        method: 'DELETE',
        path: `/users/@me/guilds/${OTHER_GUILD}`,
      }),
    ).rejects.toThrow(
      'Only /guilds/{id}, /channels/{id}, /webhooks/{id} and /invites/{code} paths can be reached while an allowlist is set.',
    )
  })

  it('checks a request path given directly, and only when an allowlist is set', async () => {
    const { rest, request } = createRest()
    await guardWith({}).checkPath(rest, '/users/@me')
    expect(request).not.toHaveBeenCalled()
    const guard = guardWith({ channels: [CHANNEL] })
    await guard.checkPath(rest, `/channels/${THREAD}/messages?limit=5`)
    await expect(guard.checkPath(rest, `/channels/${OTHER_CHANNEL}`)).rejects.toThrow(
      `Channel ${OTHER_CHANNEL} is outside the allowed guilds and channels.`,
    )
    await expect(guard.checkPath(rest, '/users/@me')).rejects.toThrow(/^Only \/guilds\/\{id\}/)
  })

  it.each([
    ['discord_sync_template', { guild_id: GUILD, code: 'hgM48av5Q69A' }],
    ['discord_set_vanity_url', { guild_id: GUILD, code: 'my-guild' }],
    ['discord_set_vanity_url', { guild_id: GUILD, code: null }],
    ['discord_transfer_guild', { guild_id: GUILD, code: '123456' }],
  ])('does not look the code of %s up as an invite', async (toolName, input) => {
    const { rest, request } = createRest()
    await guardWith({ guilds: [GUILD] }).check(rest, toolName, input)
    expect(request).not.toHaveBeenCalled()
  })

  it('allows clearing a channel setting with null', async () => {
    const { rest, request } = createRest()
    await guardWith({ guilds: [GUILD], channels: [CHANNEL] }).check(rest, 'discord_edit_event', {
      guild_id: GUILD,
      channel_id: null,
    })
    expect(request).not.toHaveBeenCalled()
  })

  it('refuses a raw guild-wide message search while a channel allowlist is set', async () => {
    const { rest } = createRest()
    const path = `/guilds/${GUILD}/messages/search`
    await guardWith({ guilds: [GUILD] }).checkPath(rest, path)
    await expect(
      guardWith({ channels: [CHANNEL] }).checkPath(rest, `${path}?content=hi`),
    ).rejects.toThrow('Use discord_search_messages with channel_ids')
  })

  it('leaves tools without a guild or channel alone', async () => {
    const { rest, request } = createRest()
    await guardWith({ guilds: [GUILD] }).check(rest, 'discord_get_user', { user_id: '1' })
    expect(request).not.toHaveBeenCalled()
  })

  it('checks every channel a search is narrowed to', async () => {
    const { rest } = createRest()
    const guard = guardWith({ channels: [CHANNEL] })
    await guard.check(rest, 'discord_search_messages', { guild_id: GUILD, channel_ids: [THREAD] })
    await expect(
      guard.check(rest, 'discord_search_messages', {
        guild_id: GUILD,
        channel_ids: [CHANNEL, OTHER_CHANNEL],
      }),
    ).rejects.toThrow(`Channel ${OTHER_CHANNEL} is outside`)
  })

  it('refuses a guild-wide search while a channel allowlist is set', async () => {
    const { rest } = createRest()
    await expect(
      guardWith({ channels: [CHANNEL] }).check(rest, 'discord_search_messages', {
        guild_id: GUILD,
      }),
    ).rejects.toThrow('discord_search_messages needs channel_ids while a channel allowlist is set.')
  })

  it('allows a guild-wide search with only a guild allowlist', async () => {
    const { rest } = createRest()
    await guardWith({ guilds: [GUILD] }).check(rest, 'discord_search_messages', { guild_id: GUILD })
  })

  it('refuses to publish an allowed announcement channel into a channel elsewhere', async () => {
    const { rest } = createRest()
    const guard = guardWith({ channels: [CHANNEL] })
    await guard.check(rest, 'discord_follow_channel', {
      channel_id: CHANNEL,
      webhook_channel_id: THREAD,
    })
    await expect(
      guard.check(rest, 'discord_follow_channel', {
        channel_id: CHANNEL,
        webhook_channel_id: OTHER_CHANNEL,
      }),
    ).rejects.toThrow(`Channel ${OTHER_CHANNEL} is outside`)
  })

  it('refuses to forward a message out of a channel elsewhere', async () => {
    const { rest } = createRest()
    const guard = guardWith({ channels: [CHANNEL] })
    await guard.check(rest, 'discord_forward_message', {
      channel_id: CHANNEL,
      source_channel_id: THREAD,
    })
    await expect(
      guard.check(rest, 'discord_forward_message', {
        channel_id: CHANNEL,
        source_channel_id: OTHER_CHANNEL,
      }),
    ).rejects.toThrow(`Channel ${OTHER_CHANNEL} is outside`)
  })
})
