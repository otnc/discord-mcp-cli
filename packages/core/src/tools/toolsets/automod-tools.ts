import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const EVENT_TYPES = { message_send: 1, member_update: 2 } as const
const TRIGGER_TYPES = {
  keyword: 1,
  spam: 3,
  keyword_preset: 4,
  mention_spam: 5,
  member_profile: 6,
} as const

const ruleSettings = {
  event_type: z
    .enum(['message_send', 'member_update'])
    .optional()
    .describe('What the rule checks: sent messages (the default) or member profiles'),
  trigger_metadata: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Trigger metadata as defined by the Discord API, such as {"keyword_filter":["spam"]}',
    ),
  enabled: z.boolean().optional(),
  exempt_roles: z.array(snowflake('Role')).max(20).optional(),
  exempt_channels: z.array(snowflake('Channel')).max(50).optional(),
  reason: auditLogReason,
}

const actions = z
  .array(z.record(z.string(), z.unknown()))
  .min(1)
  .describe(
    'Action objects as defined by the Discord API, such as [{"type":1}] to block the message',
  )

const rulePath = (guildId: string, ruleId: string) =>
  `/guilds/${guildId}/auto-moderation/rules/${ruleId}`

export const automodTools = [
  defineTool({
    name: 'discord_list_automod_rules',
    toolset: 'automod',
    command: ['automod', 'list'],
    title: 'List AutoMod rules',
    description: 'List the AutoMod rules of a guild. Needs the Manage Server permission.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/auto-moderation/rules'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/auto-moderation/rules`),
  }),
  defineTool({
    name: 'discord_get_automod_rule',
    toolset: 'automod',
    command: ['automod', 'get'],
    title: 'Get an AutoMod rule',
    description: 'Get one AutoMod rule with its trigger and actions.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/auto-moderation/rules/{rule_id}'],
    input: { guild_id: snowflake('Guild'), rule_id: snowflake('Rule') },
    run: (rest, { guild_id, rule_id }) => rest.request('GET', rulePath(guild_id, rule_id)),
  }),
  defineTool({
    name: 'discord_create_automod_rule',
    toolset: 'automod',
    command: ['automod', 'create'],
    title: 'Create an AutoMod rule',
    description:
      'Create an AutoMod rule. A guild has at most 6 keyword rules and 1 rule of each other trigger type.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/auto-moderation/rules'],
    input: {
      guild_id: snowflake('Guild'),
      name: z.string().min(1).max(100),
      trigger_type: z.enum(['keyword', 'spam', 'keyword_preset', 'mention_spam', 'member_profile']),
      actions,
      ...ruleSettings,
    },
    run: (rest, { guild_id, event_type = 'message_send', trigger_type, reason, ...rule }) =>
      rest.request('POST', `/guilds/${guild_id}/auto-moderation/rules`, {
        body: {
          ...rule,
          event_type: EVENT_TYPES[event_type],
          trigger_type: TRIGGER_TYPES[trigger_type],
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_edit_automod_rule',
    toolset: 'automod',
    command: ['automod', 'edit'],
    title: 'Edit an AutoMod rule',
    description:
      'Change an AutoMod rule. Its trigger type stays; fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/auto-moderation/rules/{rule_id}'],
    input: {
      guild_id: snowflake('Guild'),
      rule_id: snowflake('Rule'),
      name: z.string().min(1).max(100).optional(),
      actions: actions.optional(),
      ...ruleSettings,
    },
    run: (rest, { guild_id, rule_id, event_type, reason, ...rule }) =>
      rest.request('PATCH', rulePath(guild_id, rule_id), {
        body: {
          ...rule,
          event_type: event_type === undefined ? undefined : EVENT_TYPES[event_type],
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_delete_automod_rule',
    toolset: 'automod',
    command: ['automod', 'delete'],
    title: 'Delete an AutoMod rule',
    description: 'Delete an AutoMod rule.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/auto-moderation/rules/{rule_id}'],
    input: { guild_id: snowflake('Guild'), rule_id: snowflake('Rule'), reason: auditLogReason },
    run: (rest, { guild_id, rule_id, reason }) =>
      rest.request('DELETE', rulePath(guild_id, rule_id), { reason }),
  }),
]
