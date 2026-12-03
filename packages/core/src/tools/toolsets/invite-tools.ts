import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const inviteCode = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .describe('Invite code, such as abc123 from discord.gg/abc123')

export const inviteTools = [
  defineTool({
    name: 'discord_get_invite',
    toolset: 'invites',
    command: ['invite', 'get'],
    title: 'Get an invite',
    description: 'Look up an invite: its guild, channel and approximate member counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /invites/{code}'],
    input: { code: inviteCode },
    run: (rest, { code }) =>
      rest.request('GET', `/invites/${code}`, { query: { with_counts: true } }),
  }),
  defineTool({
    name: 'discord_list_invites',
    toolset: 'invites',
    command: ['invite', 'list'],
    title: 'List invites',
    description:
      'List the invites of a channel, or of a whole guild when guild_id is given instead, with their use counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/invites', 'GET /guilds/{guild_id}/invites'],
    input: {
      channel_id: snowflake('Channel').optional(),
      guild_id: snowflake('Guild').optional(),
    },
    run: (rest, { channel_id, guild_id }) => {
      if ((channel_id === undefined) === (guild_id === undefined)) {
        throw new Error('Give either channel_id or guild_id.')
      }
      return rest.request(
        'GET',
        channel_id === undefined
          ? `/guilds/${guild_id}/invites`
          : `/channels/${channel_id}/invites`,
      )
    },
  }),
  defineTool({
    name: 'discord_create_invite',
    toolset: 'invites',
    command: ['invite', 'create'],
    title: 'Create an invite',
    description: 'Create an invite to a channel.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/invites'],
    input: {
      channel_id: snowflake('Channel'),
      max_age: z
        .int()
        .min(0)
        .max(604800)
        .optional()
        .describe('Seconds until it expires, 0 for never (default 86400)'),
      max_uses: z.int().min(0).max(100).optional().describe('0 for unlimited (default 0)'),
      temporary: z
        .boolean()
        .optional()
        .describe('Kick members who joined with it when they go offline'),
      unique: z.boolean().optional().describe('Always make a new invite instead of reusing one'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, reason, ...body }) =>
      rest.request('POST', `/channels/${channel_id}/invites`, { body, reason }),
  }),
  defineTool({
    name: 'discord_delete_invite',
    toolset: 'invites',
    command: ['invite', 'delete'],
    title: 'Delete an invite',
    description: 'Revoke an invite.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /invites/{code}'],
    input: { code: inviteCode, reason: auditLogReason },
    run: (rest, { code, reason }) => rest.request('DELETE', `/invites/${code}`, { reason }),
  }),
]
