import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'

export type TargetAllowlist = {
  /** Guilds tools may act on; undefined allows every guild. */
  guilds: ReadonlySet<string> | undefined
  /** Channels tools may act on, with their threads and, for a category, its channels. */
  channels: ReadonlySet<string> | undefined
}

const ChannelScopeSchema = z.looseObject({
  guild_id: z.string().nullish(),
  parent_id: z.string().nullish(),
})
const WebhookScopeSchema = z.looseObject({ channel_id: z.string() })
const InviteScopeSchema = z.looseObject({
  guild: z.looseObject({ id: z.string() }).nullish(),
  channel: z.looseObject({ id: z.string() }).nullish(),
})
const TargetArgumentsSchema = z.looseObject({
  guild_id: z.string().optional(),
  /** null clears a channel setting, so it names no target. */
  channel_id: z.string().nullish(),
  channel_ids: z.array(z.string()).optional(),
  thread_id: z.string().optional(),
  /** The channel that discord_follow_channel publishes into. */
  webhook_channel_id: z.string().optional(),
  /** The channel that discord_forward_message reads the message from. */
  source_channel_id: z.string().optional(),
  webhook_id: z.string().optional(),
  /** An invite code in `INVITE_CODE_TOOLS`; other tools take template codes and the like here. */
  code: z.string().nullish(),
})

/** The tool arguments that `check` reads its targets from. */
export const GUARDED_ARGUMENTS = Object.keys(TargetArgumentsSchema.shape)
const RestArgumentsSchema = z.looseObject({ path: z.string() })

/**
 * Tools that read message content across a whole guild unless `channel_ids`
 * narrows them, so a channel allowlist needs that narrowing.
 */
const GUILD_WIDE_CONTENT_TOOLS = new Set(['discord_search_messages'])

/** Tools whose `code` is an invite code, which the guard looks up. */
export const INVITE_CODE_TOOLS: ReadonlySet<string> = new Set([
  'discord_get_invite',
  'discord_delete_invite',
  'discord_list_invite_target_users',
  'discord_set_invite_target_users',
  'discord_add_invite_target_users',
  'discord_remove_invite_target_users',
  'discord_accept_invite',
])

/** A thread's parent is a channel, whose parent may be a category. */
const MAX_PARENT_DEPTH = 2

/**
 * Refuses calls that target a guild or channel outside the allowlist, before
 * they are sent. `check` reads the targets of a tool call from its `guild_id`,
 * `channel_id`, `channel_ids`, `thread_id`, `webhook_channel_id`,
 * `source_channel_id`, `webhook_id` and, for the tools that take an invite, `code` arguments, or from the path of `discord_rest`. `checkPath` checks a raw
 * request path, as `discord-cli rest` sends it. A channel's guild and parents
 * are looked up once per REST client and cached. With no allowlist set,
 * every call passes without a request.
 *
 * @example
 * const guard = createTargetGuard({ guilds: new Set([guildId]), channels: undefined })
 * await guard.check(rest, tool.name, input) // throws for a channel in another guild
 * await guard.checkPath(rest, '/channels/123456789012345678/messages')
 */
export const createTargetGuard = ({ guilds, channels }: TargetAllowlist) => {
  const channelScopes = new WeakMap<
    RestClient,
    Map<string, Promise<z.infer<typeof ChannelScopeSchema>>>
  >()

  const channelScope = (rest: RestClient, channelId: string) => {
    const scopes = channelScopes.get(rest) ?? new Map()
    channelScopes.set(rest, scopes)
    const cached = scopes.get(channelId)
    if (cached) return cached
    const scope = rest
      .request('GET', `/channels/${channelId}`)
      .then((channel) => ChannelScopeSchema.parse(channel))
    scopes.set(channelId, scope)
    void scope.catch(() => scopes.delete(channelId))
    return scope
  }

  const assertGuild = (guildId: string) => {
    if (guilds && !guilds.has(guildId)) {
      throw new Error(`Guild ${guildId} is not in the allowed guilds.`)
    }
  }

  const isChannelAllowed = async (
    rest: RestClient,
    channelId: string,
    parentId: string | null | undefined,
  ) => {
    if (!channels || channels.has(channelId)) return true
    let ancestorId = parentId
    for (let depth = 0; depth < MAX_PARENT_DEPTH && ancestorId; depth++) {
      if (channels.has(ancestorId)) return true
      ancestorId = (await channelScope(rest, ancestorId)).parent_id
    }
    return false
  }

  const assertChannel = async (rest: RestClient, channelId: string) => {
    const scope = await channelScope(rest, channelId)
    const inAllowedGuild = !guilds || (scope.guild_id != null && guilds.has(scope.guild_id))
    if (!inAllowedGuild || !(await isChannelAllowed(rest, channelId, scope.parent_id))) {
      throw new Error(`Channel ${channelId} is outside the allowed guilds and channels.`)
    }
  }

  const assertWebhook = async (rest: RestClient, webhookId: string) =>
    assertChannel(
      rest,
      WebhookScopeSchema.parse(await rest.request('GET', `/webhooks/${webhookId}`)).channel_id,
    )

  const assertInvite = async (rest: RestClient, code: string) => {
    const invite = InviteScopeSchema.parse(await rest.request('GET', `/invites/${code}`))
    if (invite.channel) return assertChannel(rest, invite.channel.id)
    if (invite.guild) return assertGuild(invite.guild.id)
    throw new Error(`Invite ${code} has no guild or channel to check.`)
  }

  const assertRestPath = async (rest: RestClient, path: string) => {
    const [resource, id, subresource] = path.split('?')[0].split('/').filter(Boolean)
    if (id !== undefined && /^\d{17,20}$/.test(id)) {
      if (resource === 'guilds') {
        if (channels && decodeURIComponent(subresource ?? '') === 'messages') {
          throw new Error(
            'A raw message search reads the whole guild, so it is refused while a channel allowlist is set. Use discord_search_messages with channel_ids.',
          )
        }
        return assertGuild(id)
      }
      if (resource === 'channels') return assertChannel(rest, id)
      if (resource === 'webhooks') return assertWebhook(rest, id)
    }
    if (resource === 'invites' && id !== undefined) return assertInvite(rest, id)
    throw new Error(
      'Only /guilds/{id}, /channels/{id}, /webhooks/{id} and /invites/{code} paths can be reached while an allowlist is set.',
    )
  }

  const check = async (rest: RestClient, toolName: string, input: Record<string, unknown>) => {
    if (!guilds && !channels) return
    if (toolName === 'discord_rest')
      return assertRestPath(rest, RestArgumentsSchema.parse(input).path)
    const targets = TargetArgumentsSchema.parse(input)
    if (targets.guild_id !== undefined) assertGuild(targets.guild_id)
    if (channels && GUILD_WIDE_CONTENT_TOOLS.has(toolName) && targets.channel_ids === undefined) {
      throw new Error(`${toolName} needs channel_ids while a channel allowlist is set.`)
    }
    const channelIds = [
      targets.channel_id,
      targets.thread_id,
      targets.webhook_channel_id,
      targets.source_channel_id,
      ...(targets.channel_ids ?? []),
    ]
    for (const channelId of channelIds) {
      if (channelId != null) await assertChannel(rest, channelId)
    }
    if (targets.webhook_id !== undefined) await assertWebhook(rest, targets.webhook_id)
    if (targets.code != null && INVITE_CODE_TOOLS.has(toolName))
      await assertInvite(rest, targets.code)
  }

  const checkPath = async (rest: RestClient, path: string) => {
    if (!guilds && !channels) return
    await assertRestPath(rest, path)
  }

  return { check, checkPath }
}
