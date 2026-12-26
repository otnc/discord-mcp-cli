import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

// https://docs.discord.com/developers/resources/audit-log#audit-log-entry-object-audit-log-events
const AUDIT_LOG_EVENTS = {
  GUILD_UPDATE: 1,
  CHANNEL_CREATE: 10,
  CHANNEL_UPDATE: 11,
  CHANNEL_DELETE: 12,
  CHANNEL_OVERWRITE_CREATE: 13,
  CHANNEL_OVERWRITE_UPDATE: 14,
  CHANNEL_OVERWRITE_DELETE: 15,
  CHANNEL_POSITION_UPDATE: 16,
  MEMBER_KICK: 20,
  MEMBER_PRUNE: 21,
  MEMBER_BAN_ADD: 22,
  MEMBER_BAN_REMOVE: 23,
  MEMBER_UPDATE: 24,
  MEMBER_ROLE_UPDATE: 25,
  MEMBER_MOVE: 26,
  MEMBER_DISCONNECT: 27,
  BOT_ADD: 28,
  ROLE_CREATE: 30,
  ROLE_UPDATE: 31,
  ROLE_DELETE: 32,
  ROLE_POSITION_UPDATE: 33,
  INVITE_CREATE: 40,
  INVITE_UPDATE: 41,
  INVITE_DELETE: 42,
  WEBHOOK_CREATE: 50,
  WEBHOOK_UPDATE: 51,
  WEBHOOK_DELETE: 52,
  EMOJI_CREATE: 60,
  EMOJI_UPDATE: 61,
  EMOJI_DELETE: 62,
  MESSAGE_DELETE: 72,
  MESSAGE_BULK_DELETE: 73,
  MESSAGE_PIN: 74,
  MESSAGE_UNPIN: 75,
  INTEGRATION_CREATE: 80,
  INTEGRATION_UPDATE: 81,
  INTEGRATION_DELETE: 82,
  STAGE_INSTANCE_CREATE: 83,
  STAGE_INSTANCE_UPDATE: 84,
  STAGE_INSTANCE_DELETE: 85,
  STICKER_CREATE: 90,
  STICKER_UPDATE: 91,
  STICKER_DELETE: 92,
  GUILD_SCHEDULED_EVENT_CREATE: 100,
  GUILD_SCHEDULED_EVENT_UPDATE: 101,
  GUILD_SCHEDULED_EVENT_DELETE: 102,
  THREAD_CREATE: 110,
  THREAD_UPDATE: 111,
  THREAD_DELETE: 112,
  APPLICATION_COMMAND_PERMISSION_UPDATE: 121,
  SOUNDBOARD_SOUND_CREATE: 130,
  SOUNDBOARD_SOUND_UPDATE: 131,
  SOUNDBOARD_SOUND_DELETE: 132,
  AUTO_MODERATION_RULE_CREATE: 140,
  AUTO_MODERATION_RULE_UPDATE: 141,
  AUTO_MODERATION_RULE_DELETE: 142,
  AUTO_MODERATION_BLOCK_MESSAGE: 143,
  AUTO_MODERATION_FLAG_TO_CHANNEL: 144,
  AUTO_MODERATION_USER_COMMUNICATION_DISABLED: 145,
  AUTO_MODERATION_QUARANTINE_USER: 146,
  CREATOR_MONETIZATION_REQUEST_CREATED: 150,
  CREATOR_MONETIZATION_TERMS_ACCEPTED: 151,
  ONBOARDING_PROMPT_CREATE: 163,
  ONBOARDING_PROMPT_UPDATE: 164,
  ONBOARDING_PROMPT_DELETE: 165,
  ONBOARDING_CREATE: 166,
  ONBOARDING_UPDATE: 167,
  HOME_SETTINGS_CREATE: 190,
  HOME_SETTINGS_UPDATE: 191,
  VOICE_CHANNEL_STATUS_CREATE: 192,
  VOICE_CHANNEL_STATUS_DELETE: 193,
}

type AuditLogEvent = keyof typeof AUDIT_LOG_EVENTS
const eventNames = Object.keys(AUDIT_LOG_EVENTS) as AuditLogEvent[]

export const auditLogTools = [
  defineTool({
    name: 'discord_get_audit_log',
    toolset: 'audit-log',
    command: ['audit-log', 'list'],
    title: 'Read the audit log',
    description:
      'List the newest audit log entries of a guild, with the users, webhooks and other objects they mention. Needs the View Audit Log permission.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/audit-logs'],
    input: {
      guild_id: snowflake('Guild'),
      user_id: snowflake('User').optional().describe('Only entries made by this user'),
      target_id: snowflake('Target')
        .optional()
        .describe('Only entries about this user, channel, role or other target'),
      action_type: z
        .union([z.enum(eventNames), z.int().positive()])
        .optional()
        .describe('Audit log event name or number, such as MEMBER_BAN_ADD or 22'),
      before: snowflake('Entry').optional().describe('List entries older than this entry'),
      after: snowflake('Entry').optional().describe('List entries newer than this entry'),
      limit: z.int().min(1).max(100).optional().describe('1 to 100, 50 by default'),
    },
    run: (rest, { guild_id, ...query }) => {
      if (typeof query.action_type === 'string') {
        query.action_type = AUDIT_LOG_EVENTS[query.action_type]
      }
      return rest.request('GET', `/guilds/${guild_id}/audit-logs`, { query })
    },
  }),
]
