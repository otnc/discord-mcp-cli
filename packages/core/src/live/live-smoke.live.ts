// Runs the tools against the live API in a test guild and records each route
// Discord answered with 2xx in docs/live-verified.json. Run it by hand with
// `pnpm run test:live`; CONTRIBUTING.md lists the variables it reads. It never
// runs in CI, and it removes what it creates, even when a step fails.
import { readFile, writeFile } from 'node:fs/promises'
import { afterAll, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { type Profile, ProfileSchema } from '../config/config-schema'
import { resolveProfile } from '../config/resolve-profile'
import { createProfileRestClient } from '../rest/create-profile-rest-client'
import { DiscordApiError, DiscordRestError } from '../rest/errors'
import { allTools } from '../tools/all-tools'
import type { DiscordTool, ProfileType } from '../tools/define-tool'
import { withoutGatewayStore } from '../tools/without-gateway-store'
import { LiveRecordsSchema, recordVerified, type SentRequest, verifiedRoutes } from './live-records'

// An empty value, as .env.example leaves it, counts as not set.
const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''))
const guildId = env.DISCORD_LIVE_GUILD_ID ?? ''
const botToken = env.DISCORD_LIVE_BOT_TOKEN
const targetUserId = env.DISCORD_LIVE_TARGET_USER_ID
const webhookUrl = env.DISCORD_LIVE_WEBHOOK_URL
const socialSdk = env.DISCORD_LIVE_SOCIAL_SDK === '1'
const oauthToken = env.DISCORD_LIVE_OAUTH_TOKEN
const userToken =
  env.DISCORD_LIVE_ACCEPT_USER_TOKEN_RISK === '1' ? env.DISCORD_LIVE_USER_TOKEN : undefined

const RECORDS_URL = new URL('../../../../docs/live-verified.json', import.meta.url)
// A 1x1 PNG, the smallest image Discord takes as an emoji.
const PIXEL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const UNKNOWN_MEMBER_VERIFICATION_FORM = 10068

const verified: { route: string; tool: string; profile: ProfileType }[] = []

/** A REST client for `profile` whose tool runs record the routes Discord accepted. */
const connect = async (profile: Profile) => {
  const sent: SentRequest[] = []
  const fetchAndLog: typeof fetch = async (input, init) => {
    const response = await fetch(input, init)
    sent.push({
      method: init?.method ?? 'GET',
      url: input instanceof Request ? input.url : String(input),
      status: response.status,
    })
    return response
  }
  const { rest } = await createProfileRestClient(resolveProfile(profile, env), {
    clientVersion: 'live-smoke',
    fetch: fetchAndLog,
  })
  return async (name: string, input: Record<string, unknown> = {}) => {
    // Widened to DiscordTool, since the union of every tool's run takes no one input.
    const tool: DiscordTool | undefined = allTools.find((candidate) => candidate.name === name)
    if (tool === undefined) throw new Error(`No tool named ${name}`)
    sent.splice(0)
    const result = await tool.run(
      rest,
      z.object(tool.input).parse(input),
      withoutGatewayStore('The live smoke test does not run the Gateway daemon'),
    )
    for (const route of verifiedRoutes(tool, sent)) {
      verified.push({ route, tool: name, profile: profile.type })
    }
    return result
  }
}

/**
 * Connects on the first tool run, so a skipped suite, whose body still runs to
 * collect its tests, sends nothing.
 */
const connectOnFirstRun = (profile: () => Profile) => {
  let client: ReturnType<typeof connect> | undefined
  return async (name: string, input?: Record<string, unknown>) => {
    client ??= connect(profile())
    return (await client)(name, input)
  }
}

const IdSchema = z.object({ id: z.string() })
const idOf = (result: unknown) => IdSchema.parse(result).id
const firstIdOf = (result: unknown) => z.array(IdSchema).min(1).parse(result)[0].id

/** Undo steps for what the run created, by name, so a delete step can take its own off. */
const cleanups = new Map<string, () => Promise<unknown>>()

const state = {
  botUserId: '',
  channelId: '',
  messageId: '',
  threadId: '',
  webhookId: '',
  webhookToken: '',
  webhookMessageId: '',
  inviteCode: '',
  roleId: '',
  eventId: '',
  emojiId: '',
  ruleId: '',
  applicationId: '',
}

afterAll(async () => {
  const failures: unknown[] = []
  for (const [name, undo] of [...cleanups].reverse()) {
    await undo().catch((error: unknown) =>
      failures.push(new Error(`Cleanup ${name} failed`, { cause: error })),
    )
  }
  if (verified.length > 0) {
    const records = LiveRecordsSchema.parse(JSON.parse(await readFile(RECORDS_URL, 'utf8')))
    const updated = recordVerified(records, verified, new Date().toISOString().slice(0, 10))
    await writeFile(RECORDS_URL, `${JSON.stringify(updated, null, 2)}\n`)
    console.log(
      `Recorded ${new Set(verified.map(({ route }) => route)).size} routes in docs/live-verified.json. Run pnpm run coverage:docs to update docs/coverage.md.`,
    )
  }
  if (failures.length > 0)
    throw new AggregateError(failures, 'Some cleanups failed; check the test guild')
})

describe.skipIf(botToken === undefined || guildId === '')('bot profile in the test guild', () => {
  const run = connectOnFirstRun(() => ProfileSchema.parse({ type: 'bot', token: botToken }))

  it('reads the account and the guild', async () => {
    state.botUserId = idOf(await run('discord_get_current_user'))
    await run('discord_get_user', { user_id: state.botUserId })
    await run('discord_list_guilds')
    await run('discord_get_guild', { guild_id: guildId })
    await run('discord_list_channels', { guild_id: guildId })
    await run('discord_list_roles', { guild_id: guildId })
    await run('discord_get_member', { guild_id: guildId, user_id: state.botUserId })
    await run('discord_list_active_threads', { guild_id: guildId })
    await run('discord_list_bans', { guild_id: guildId })
    await run('discord_list_webhooks', { guild_id: guildId })
    await run('discord_list_invites', { guild_id: guildId })
    await run('discord_list_events', { guild_id: guildId })
    await run('discord_list_emojis', { guild_id: guildId })
    await run('discord_list_stickers', { guild_id: guildId })
    await run('discord_list_automod_rules', { guild_id: guildId })
    await run('discord_get_audit_log', { guild_id: guildId, limit: 5 })
    await run('discord_list_default_sounds')
    await run('discord_get_guild_preview', { guild_id: guildId })
    await run('discord_list_integrations', { guild_id: guildId })
    await run('discord_preview_prune', { guild_id: guildId, days: 30 })
    await run('discord_list_voice_regions')
    await run('discord_list_voice_regions', { guild_id: guildId })
    await run('discord_list_sounds', { guild_id: guildId })
    await run('discord_count_role_members', { guild_id: guildId })
    await run('discord_get_guild_permissions', {
      guild_id: guildId,
      target_id: state.botUserId,
      target_type: 'member',
    })
    await run('discord_get_guild_permissions', {
      guild_id: guildId,
      target_id: guildId,
      target_type: 'role',
    })
    // Pausing nothing until null changes nothing, but still sends the request.
    await run('discord_pause_guild_activity', {
      guild_id: guildId,
      invites_disabled_until: null,
      dms_disabled_until: null,
    })
  })

  it('reads standard stickers', async () => {
    const packs = z
      .object({ sticker_packs: z.array(z.object({ id: z.string(), stickers: z.array(IdSchema) })) })
      .parse(await run('discord_list_sticker_packs'))
    const [pack] = packs.sticker_packs
    if (pack === undefined) throw new Error('Discord listed no sticker packs')
    await run('discord_list_sticker_packs', { pack_id: pack.id })
    const [sticker] = pack.stickers
    if (sticker === undefined) throw new Error(`Sticker pack ${pack.id} has no stickers`)
    await run('discord_get_sticker', { sticker_id: sticker.id })
  })

  // Discord allows only a couple of widget setting changes per half hour or so,
  // so the step reads and leaves the setting as the guild has it.
  it('reads the widget settings, and the widget when it is on', async () => {
    const settings = z
      .object({ enabled: z.boolean() })
      .parse(await run('discord_get_widget_settings', { guild_id: guildId }))
    if (!settings.enabled) return
    await run('discord_get_widget', { guild_id: guildId })
    await run('discord_get_widget', { guild_id: guildId, image_style: 'shield' })
  })

  // The bot could set up a form, but turning it off again leaves an empty form
  // behind, so the step reads only and skips a guild that has never had one.
  it('reads the membership screening form, when the guild has one', async () => {
    try {
      await run('discord_get_member_verification', { guild_id: guildId })
    } catch (error) {
      if (error instanceof DiscordApiError && error.code === UNKNOWN_MEMBER_VERIFICATION_FORM)
        return
      throw error
    }
  })

  it('creates, syncs, edits and deletes a guild template', async () => {
    const { code } = z
      .object({ code: z.string() })
      .parse(await run('discord_create_template', { guild_id: guildId, name: 'dmc live' }))
    const template = { guild_id: guildId, code }
    cleanups.set('template', () => run('discord_delete_template', template))
    await run('discord_get_template', { code })
    await run('discord_list_templates', { guild_id: guildId })
    await run('discord_sync_template', template)
    await run('discord_edit_template', { ...template, name: 'dmc live, edited' })
    await run('discord_delete_template', template)
    cleanups.delete('template')
  })

  it('lists, searches and filters members, which needs the Server Members intent', {
    timeout: 120_000,
  }, async () => {
    await run('discord_list_members', { guild_id: guildId, limit: 5 })
    await run('discord_search_members', { guild_id: guildId, query: 'a', limit: 5 })
    const filter = () =>
      run('discord_filter_members', {
        guild_id: guildId,
        joined_after: '2015-01-01T00:00:00Z',
        sort: 'joined_newest',
        limit: 5,
      })
    try {
      await filter()
    } catch (error) {
      // A guild nobody searched lately is indexed on the first request, which the tool
      // reports with the wait Discord asked for, so the step waits once and tries again.
      const wait =
        error instanceof DiscordRestError && error.message.match(/Try again in (\d+) second/)
      if (!wait) throw error
      await new Promise((resolve) => setTimeout(resolve, Number(wait[1]) * 1000))
      await filter()
    }
  })

  it('creates and changes a channel', async () => {
    state.channelId = idOf(
      await run('discord_create_channel', {
        guild_id: guildId,
        name: `dmc-live-${Date.now()}`,
        reason: 'discord-mcp-cli live smoke test',
      }),
    )
    cleanups.set('channel', () => run('discord_delete_channel', { channel_id: state.channelId }))
    await run('discord_get_channel', { channel_id: state.channelId })
    await run('discord_edit_channel', { channel_id: state.channelId, topic: 'live smoke test' })
    await run('discord_set_channel_permissions', {
      channel_id: state.channelId,
      target_id: guildId,
      target_type: 'role',
      deny: '0',
    })
    await run('discord_get_channel_permissions', {
      channel_id: state.channelId,
      target_id: guildId,
      target_type: 'role',
    })
    await run('discord_get_channel_permissions', {
      channel_id: state.channelId,
      target_id: state.botUserId,
      target_type: 'member',
      implicit: false,
    })
    await run('discord_delete_channel_permissions', {
      channel_id: state.channelId,
      target_id: guildId,
    })
    await run('discord_trigger_typing', { channel_id: state.channelId })
  })

  it('creates, edits and deletes a forum tag in a forum of its own', async () => {
    const channel_id = idOf(
      await run('discord_create_channel', {
        guild_id: guildId,
        name: `dmc-live-forum-${Date.now()}`,
        type: 'forum',
        reason: 'discord-mcp-cli live smoke test',
      }),
    )
    cleanups.set('forum', () => run('discord_delete_channel', { channel_id }))
    const { available_tags } = z
      .object({ available_tags: z.array(z.object({ id: z.string(), name: z.string() })) })
      .parse(await run('discord_create_forum_tag', { channel_id, name: 'dmc live' }))
    const tag = available_tags.find(({ name }) => name === 'dmc live')
    if (tag === undefined) throw new Error('The new tag is missing from the forum')
    await run('discord_edit_forum_tag', { channel_id, tag_id: tag.id, name: 'dmc live, edited' })
    await run('discord_delete_forum_tag', { channel_id, tag_id: tag.id })
    await run('discord_delete_channel', { channel_id })
    cleanups.delete('forum')
  })

  it('sends, edits, reacts to and pins a message', async () => {
    const channel_id = state.channelId
    state.messageId = firstIdOf(await run('discord_send_message', { channel_id, content: 'hello' }))
    const message_id = state.messageId
    await run('discord_get_message', { channel_id, message_id })
    await run('discord_get_messages', { channel_id, limit: 5 })
    await run('discord_edit_message', { channel_id, message_id, content: 'hello, edited' })
    await run('discord_add_reaction', { channel_id, message_id, emoji: '👍' })
    await run('discord_get_reactions', { channel_id, message_id, emoji: '👍' })
    await run('discord_remove_reaction', { channel_id, message_id, emoji: '👍' })
    await run('discord_add_reaction', { channel_id, message_id, emoji: '👍' })
    await run('discord_remove_user_reaction', {
      channel_id,
      message_id,
      emoji: '👍',
      user_id: state.botUserId,
    })
    await run('discord_add_reaction', { channel_id, message_id, emoji: '👍' })
    await run('discord_clear_reactions', { channel_id, message_id, emoji: '👍' })
    await run('discord_add_reaction', { channel_id, message_id, emoji: '👍' })
    await run('discord_clear_reactions', { channel_id, message_id })
    await run('discord_pin_message', { channel_id, message_id })
    await run('discord_get_pins', { channel_id })
    await run('discord_unpin_message', { channel_id, message_id })
  })

  it('deletes messages one at a time and in bulk', async () => {
    const channel_id = state.channelId
    const sendOne = async () =>
      firstIdOf(await run('discord_send_message', { channel_id, content: 'x' }))
    await run('discord_delete_message', { channel_id, message_id: await sendOne() })
    await run('discord_bulk_delete_messages', {
      channel_id,
      message_ids: [await sendOne(), await sendOne()],
    })
  })

  it('starts a thread from the message and talks in it', async () => {
    state.threadId = idOf(
      await run('discord_create_thread', {
        channel_id: state.channelId,
        message_id: state.messageId,
        name: 'live thread',
      }),
    )
    await run('discord_join_thread', { thread_id: state.threadId })
    await run('discord_send_message', { channel_id: state.threadId, content: 'in the thread' })
    await run('discord_list_archived_threads', { channel_id: state.channelId })
    await run('discord_list_thread_members', { thread_id: state.threadId })
    await run('discord_get_thread_member', { thread_id: state.threadId, user_id: state.botUserId })
    await run('discord_search_threads', { channel_id: state.channelId, name: 'live' })
    await run('discord_list_my_archived_threads', { channel_id: state.channelId })
    await run('discord_leave_thread', { thread_id: state.threadId })
  })

  it('finds the message with search', { timeout: 120_000 }, async () => {
    await run('discord_search_messages', { guild_id: guildId, channel_ids: [state.channelId] })
  })

  it('creates a webhook and uses it with a webhook profile', async () => {
    const webhook = z
      .object({ id: z.string(), token: z.string() })
      .parse(await run('discord_create_webhook', { channel_id: state.channelId, name: 'live' }))
    state.webhookId = webhook.id
    state.webhookToken = webhook.token
    cleanups.set('webhook', () => run('discord_delete_webhook', { webhook_id: state.webhookId }))
    await run('discord_list_webhooks', { channel_id: state.channelId })
    await run('discord_get_webhook_info', { webhook_id: webhook.id })
    await run('discord_edit_webhook', { webhook_id: webhook.id, name: 'live, edited' })

    const runAsWebhook = connectOnFirstRun(() =>
      ProfileSchema.parse({
        type: 'webhook',
        url: `https://discord.com/api/webhooks/${webhook.id}/${webhook.token}`,
      }),
    )
    await runAsWebhook('discord_get_webhook')
    const message_id = firstIdOf(await runAsWebhook('discord_execute_webhook', { content: 'hook' }))
    await runAsWebhook('discord_get_webhook_message', { message_id })
    await runAsWebhook('discord_edit_webhook_message', { message_id, content: 'hook, edited' })
    await runAsWebhook('discord_delete_webhook_message', { message_id })
    await runAsWebhook('discord_edit_this_webhook', { name: 'live, edited by itself' })
    await runAsWebhook('discord_execute_slack_webhook', { text: 'slack-style' })
    const user = {
      id: 1,
      login: 'octocat',
      html_url: 'https://github.com/octocat',
      avatar_url: 'https://github.com/octocat.png',
    }
    await runAsWebhook('discord_execute_github_webhook', {
      event: 'push',
      payload: {
        ref: 'refs/heads/main',
        compare: 'https://github.com/octocat/hello/compare/a...b',
        forced: false,
        repository: {
          id: 1,
          name: 'hello',
          full_name: 'octocat/hello',
          html_url: 'https://github.com/octocat/hello',
        },
        sender: user,
        commits: [
          {
            id: 'b'.repeat(40),
            url: `https://github.com/octocat/hello/commit/${'b'.repeat(40)}`,
            message: 'live smoke test',
            author: { name: 'octocat', username: 'octocat' },
          },
        ],
      },
    })

    // The webhook profile deletes its own webhook, which the bot made for the test.
    await runAsWebhook('discord_delete_this_webhook')
    cleanups.delete('webhook')
  })

  it('creates, reads and deletes an invite', async () => {
    const invite = z
      .object({ code: z.string() })
      .parse(await run('discord_create_invite', { channel_id: state.channelId, max_age: 300 }))
    cleanups.set('invite', () => run('discord_delete_invite', { code: invite.code }))
    await run('discord_get_invite', { code: invite.code })
    await run('discord_list_invites', { channel_id: state.channelId })
    await run('discord_add_invite_target_users', { code: invite.code, user_ids: [state.botUserId] })
    await run('discord_list_invite_target_users', { code: invite.code })
    await run('discord_remove_invite_target_users', {
      code: invite.code,
      user_ids: [state.botUserId],
    })
    await run('discord_delete_invite', { code: invite.code })
    cleanups.delete('invite')
  })

  it('creates a role, gives it to the bot and deletes it', async () => {
    state.roleId = idOf(await run('discord_create_role', { guild_id: guildId, name: 'dmc-live' }))
    cleanups.set('role', () =>
      run('discord_delete_role', { guild_id: guildId, role_id: state.roleId }),
    )
    const role = { guild_id: guildId, role_id: state.roleId }
    await run('discord_edit_role', { ...role, name: 'dmc-live-edited' })
    await run('discord_get_role', role)
    await run('discord_move_roles', {
      guild_id: guildId,
      positions: [{ id: state.roleId, position: 1 }],
    })
    await run('discord_add_member_role', { ...role, user_id: state.botUserId })
    await run('discord_remove_member_role', { ...role, user_id: state.botUserId })
    await run('discord_delete_role', role)
    cleanups.delete('role')
  })

  it('schedules and deletes an external event', async () => {
    const start = Date.now() + 24 * 60 * 60 * 1000
    state.eventId = idOf(
      await run('discord_create_event', {
        guild_id: guildId,
        name: 'dmc live',
        kind: 'external',
        location: 'nowhere',
        start_time: new Date(start).toISOString(),
        end_time: new Date(start + 60 * 60 * 1000).toISOString(),
      }),
    )
    const event = { guild_id: guildId, event_id: state.eventId }
    cleanups.set('event', () => run('discord_delete_event', event))
    await run('discord_get_event', event)
    await run('discord_edit_event', { ...event, name: 'dmc live, edited' })
    await run('discord_list_event_users', event)
    await run('discord_count_event_users', event)
    await run('discord_delete_event', event)
    cleanups.delete('event')
  })

  it('creates, renames and deletes an emoji', async () => {
    state.emojiId = idOf(
      await run('discord_create_emoji', { guild_id: guildId, name: 'dmc_live', image: PIXEL_PNG }),
    )
    const emoji = { guild_id: guildId, emoji_id: state.emojiId }
    cleanups.set('emoji', () => run('discord_delete_emoji', emoji))
    await run('discord_edit_emoji', { ...emoji, name: 'dmc_live_edited' })
    await run('discord_get_emoji', emoji)
    await run('discord_delete_emoji', emoji)
    cleanups.delete('emoji')
  })

  it('creates, changes and deletes an AutoMod rule', async () => {
    state.ruleId = idOf(
      await run('discord_create_automod_rule', {
        guild_id: guildId,
        name: 'dmc live',
        trigger_type: 'keyword',
        trigger_metadata: { keyword_filter: ['dmc-live-never-typed'] },
        actions: [{ type: 1 }],
        enabled: false,
      }),
    )
    const rule = { guild_id: guildId, rule_id: state.ruleId }
    cleanups.set('automod rule', () => run('discord_delete_automod_rule', rule))
    await run('discord_get_automod_rule', rule)
    await run('discord_edit_automod_rule', { ...rule, name: 'dmc live edited' })
    await run('discord_delete_automod_rule', rule)
    cleanups.delete('automod rule')
  })

  it('reads its application, the Gateway and entitlements', async () => {
    const app = z
      .object({ id: z.string(), description: z.string() })
      .parse(await run('discord_get_application'))
    state.applicationId = app.id
    await run('discord_get_application', { application_id: app.id })
    // Writing back the description it has changes nothing.
    await run('discord_edit_application', { description: app.description })
    await run('discord_get_oauth2_application')
    await run('discord_get_oauth2_public_keys')
    await run('discord_get_gateway')
    await run('discord_get_gateway', { shards: false })
    await run('discord_list_commands', { application_id: app.id })
    await run('discord_get_role_connection_metadata', { application_id: app.id })
    await run('discord_list_entitlements', { application_id: app.id, limit: 5 })
    await run('discord_list_application_assets', { application_id: app.id })
  })

  it('creates, edits and deletes a guild command', async () => {
    const scope = { application_id: state.applicationId, guild_id: guildId }
    const existing = z
      .array(z.record(z.string(), z.unknown()))
      .parse(await run('discord_list_commands', scope))
    const command = {
      ...scope,
      command_id: idOf(
        await run('discord_create_command', {
          ...scope,
          name: 'dmc-live',
          description: 'discord-mcp-cli live smoke test',
        }),
      ),
    }
    cleanups.set('command', () => run('discord_delete_command', command))
    await run('discord_get_command', command)
    await run('discord_edit_command', { ...command, description: 'edited' })
    await run('discord_list_commands', scope)
    await run('discord_get_command_permissions', scope)
    await run('discord_delete_command', command)
    cleanups.delete('command')
    // Writing back the commands the guild had leaves them as they were.
    await run('discord_set_commands', { ...scope, commands: existing })
  })

  it('creates, renames and deletes an application emoji', async () => {
    const emoji = {
      application_id: state.applicationId,
      emoji_id: idOf(
        await run('discord_create_application_emoji', {
          application_id: state.applicationId,
          name: `dmc_live_${Date.now()}`,
          image: PIXEL_PNG,
        }),
      ),
    }
    cleanups.set('application emoji', () => run('discord_delete_application_emoji', emoji))
    await run('discord_list_application_emojis', { application_id: state.applicationId })
    await run('discord_list_application_emojis', emoji)
    await run('discord_edit_application_emoji', { ...emoji, name: 'dmc_live_edited' })
    await run('discord_delete_application_emoji', emoji)
    cleanups.delete('application emoji')
  })

  it.skipIf(!socialSdk)('creates a Social SDK lobby, talks in it and deletes it', async () => {
    const lobby = {
      lobby_id: idOf(await run('discord_create_lobby', { name: 'dmc live', metadata: { a: 'b' } })),
    }
    cleanups.set('lobby', () => run('discord_delete_lobby', lobby))
    await run('discord_get_lobby', lobby)
    await run('discord_edit_lobby', { ...lobby, name: 'dmc live, edited' })
    const message_id = idOf(await run('discord_send_lobby_message', { ...lobby, content: 'hello' }))
    await run('discord_get_lobby_messages', { ...lobby, limit: 5 })
    await run('discord_set_message_moderation_metadata', {
      ...lobby,
      message_id,
      metadata: { verdict: 'ok' },
    })
    await run('discord_delete_lobby', lobby)
    cleanups.delete('lobby')
  })

  it('sets and clears its own nickname', async () => {
    cleanups.set('nickname', () =>
      run('discord_set_my_nickname', { guild_id: guildId, nick: null }),
    )
    await run('discord_set_my_nickname', { guild_id: guildId, nick: 'dmc live' })
    await run('discord_set_my_nickname', { guild_id: guildId, nick: null })
    cleanups.delete('nickname')
  })

  it.skipIf(targetUserId === undefined)('times out and DMs the target user', async () => {
    const member = { guild_id: guildId, user_id: targetUserId }
    cleanups.set('timeout', () => run('discord_timeout_member', { ...member, minutes: 0 }))
    await run('discord_timeout_member', { ...member, minutes: 1, reason: 'live smoke test' })
    await run('discord_timeout_member', { ...member, minutes: 0 })
    cleanups.delete('timeout')
    const dm = idOf(await run('discord_open_dm', { user_id: targetUserId }))
    await run('discord_send_message', {
      channel_id: dm,
      content: 'discord-mcp-cli live smoke test',
    })
    await run('discord_get_dm_channel', { user_id: targetUserId })
  })

  it('deletes the channel', async () => {
    await run('discord_delete_channel', { channel_id: state.channelId })
    cleanups.delete('channel')
    expect(cleanups.size).toBe(0)
  })
})

describe.skipIf(webhookUrl === undefined)('webhook profile', () => {
  const run = connectOnFirstRun(() => ProfileSchema.parse({ type: 'webhook', url: webhookUrl }))

  it('sends, reads, edits and deletes a message through the webhook', async () => {
    await run('discord_get_webhook')
    const message_id = firstIdOf(await run('discord_execute_webhook', { content: 'live' }))
    await run('discord_get_webhook_message', { message_id })
    await run('discord_edit_webhook_message', { message_id, content: 'live, edited' })
    await run('discord_delete_webhook_message', { message_id })
  })
})

describe.skipIf(oauthToken === undefined)('OAuth2 profile, reading only', () => {
  const run = connectOnFirstRun(() => ProfileSchema.parse({ type: 'oauth', token: oauthToken }))

  it('reads what the scopes of the token allow', async () => {
    const { application, scopes } = z
      .object({ application: IdSchema, scopes: z.array(z.string()) })
      .parse(await run('discord_get_oauth2_authorization'))
    await run('discord_get_oauth2_public_keys')
    const granted = new Set(scopes)
    const application_id = application.id
    if (granted.has('identify')) await run('discord_get_current_user')
    if (granted.has('guilds')) await run('discord_list_guilds')
    if (granted.has('connections')) await run('discord_list_connections')
    if (granted.has('openid')) await run('discord_get_openid_userinfo')
    if (granted.has('guilds.members.read') && guildId !== '') {
      await run('discord_get_my_member', { guild_id: guildId })
    }
    if (granted.has('applications.entitlements')) {
      await run('discord_list_my_entitlements', { application_id })
    }
    if (granted.has('role_connections.write')) {
      await run('discord_get_my_role_connection', { application_id })
    }
  })
})

describe.skipIf(userToken === undefined)('user profile, reading only', () => {
  const run = connectOnFirstRun(() => ProfileSchema.parse({ type: 'user', token: userToken }))

  it('reads the account, its relationships, DMs and settings', async () => {
    const userId = idOf(await run('discord_get_current_user'))
    await run('discord_list_guilds')
    await run('discord_get_user_profile', { user_id: userId })
    await run('discord_list_relationships')
    const dms = z.array(IdSchema).parse(await run('discord_list_dms'))
    if (dms.length > 0) {
      await run('discord_search_dm_messages', { channel_id: dms[0].id, limit: 1 })
    }
    await run('discord_get_settings', { fields: ['versions'] })
  })

  it('reads its connections, sessions and giftable entitlements', async () => {
    await run('discord_list_connections')
    await run('discord_list_sessions')
    await run('discord_list_giftable_entitlements')
  })

  it('reads billing, boosts and quests without changing them', async () => {
    await run('discord_list_subscriptions')
    await run('discord_list_payment_sources')
    await run('discord_list_payments', { limit: 1 })
    await run('discord_list_boost_slots')
    const { quests } = z
      .object({ quests: z.array(IdSchema) })
      .parse(await run('discord_list_quests'))
    if (quests.length > 0) await run('discord_get_quest', { quest_id: quests[0].id })
    await run('discord_list_claimed_quests')
  })

  it('reads its mentions, notes, friend suggestions and recent avatars', async () => {
    await run('discord_list_recent_mentions', { limit: 5 })
    await run('discord_list_notes')
    await run('discord_list_friend_suggestions')
    await run('discord_list_recent_avatars')
    await run('discord_search_all_dms', { limit: 1 })
    if (targetUserId !== undefined) {
      await run('discord_list_mutual_friends', { user_id: targetUserId })
    }
  })

  it.skipIf(guildId === '')(
    'reads its events and the members of a role in the test guild',
    async () => {
      await run('discord_list_my_events', { guild_id: guildId })
      const roles = z.array(IdSchema).parse(await run('discord_list_roles', { guild_id: guildId }))
      // The @everyone role shares the guild's ID, and Discord lists no members for it.
      const role = roles.find(({ id }) => id !== guildId)
      if (role === undefined) return
      await run('discord_list_role_member_ids', { guild_id: guildId, role_id: role.id })
    },
  )
})
