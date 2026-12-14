import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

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
        .int()
        .positive()
        .optional()
        .describe('Audit log event number, such as 22 for a ban or 72 for a message delete'),
      before: snowflake('Entry').optional().describe('List entries older than this entry'),
      after: snowflake('Entry').optional().describe('List entries newer than this entry'),
      limit: z.int().min(1).max(100).optional().describe('1 to 100, 50 by default'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/audit-logs`, { query }),
  }),
]
