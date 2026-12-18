import { z } from 'zod'
import { dataUriToFile } from '../../data-uri/data-uri-to-file'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, dataUri, snowflake } from '../fields'

const inviteCode = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .describe('Invite code, such as abc123 from discord.gg/abc123')

/** The invite flags a caller may set; the other invite flags are Discord's to set. */
const INVITE_FLAGS = {
  IS_GUEST_INVITE: 1 << 0,
  IS_APPLICATION_BYPASS: 1 << 3,
} as const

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
    input: {
      code: inviteCode,
      guild_scheduled_event_id: snowflake('Event')
        .optional()
        .describe('Include this scheduled event of the guild in the result'),
      with_permissions: z
        .boolean()
        .optional()
        .describe('Include the permission-related fields of the invite'),
    },
    run: (rest, { code, guild_scheduled_event_id, with_permissions }) =>
      rest.request('GET', `/invites/${code}`, {
        query: { with_counts: true, guild_scheduled_event_id, with_permissions },
      }),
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
    description:
      'Create an invite to a channel: to watch a stream when target_type is stream, to an activity when it is embedded_application, otherwise to the channel. role_ids are given to those who join with it, and target_user_ids limit who can use it.',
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
      target_type: z
        .enum(['stream', 'embedded_application'])
        .optional()
        .describe("What the invite opens: a member's stream, or an activity"),
      target_user_id: snowflake('User').optional().describe('Whose stream a stream invite shows'),
      target_application_id: snowflake('Application')
        .optional()
        .describe('The activity an embedded_application invite opens'),
      role_ids: z
        .array(snowflake('Role'))
        .max(250)
        .optional()
        .describe('Roles given to those who join with the invite'),
      target_user_ids: z
        .array(snowflake('User'))
        .max(1000)
        .optional()
        .describe('The only users who can use the invite'),
      flags: z
        .array(z.enum(['IS_GUEST_INVITE', 'IS_APPLICATION_BYPASS']))
        .optional()
        .describe(
          'Invite flags: IS_GUEST_INVITE grants one-time access to a voice channel without joining the guild, IS_APPLICATION_BYPASS lets those who join skip guild join requests',
        ),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, target_type, flags, reason, ...body }) => {
      const target = (() => {
        switch (target_type) {
          case 'stream':
            if (body.target_user_id === undefined) {
              throw new Error('target_type stream needs target_user_id.')
            }
            return 1
          case 'embedded_application':
            if (body.target_application_id === undefined) {
              throw new Error('target_type embedded_application needs target_application_id.')
            }
            return 2
          case undefined:
            if (body.target_user_id !== undefined || body.target_application_id !== undefined) {
              throw new Error('target_user_id and target_application_id need target_type.')
            }
            return undefined
        }
      })()
      return rest.request('POST', `/channels/${channel_id}/invites`, {
        body: {
          ...body,
          target_type: target,
          flags: flags?.reduce((bits, flag) => bits | INVITE_FLAGS[flag], 0),
        },
        reason,
      })
    },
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
  defineTool({
    name: 'discord_list_invite_target_users',
    toolset: 'invites',
    command: ['invite', 'target-users'],
    title: 'List who an invite is for',
    description:
      'Get the users an invite is limited to, as Discord stores them, or the status of the job that is updating them when job_status is true.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /invites/{code}/target-users', 'GET /invites/{code}/target-users/job-status'],
    input: {
      code: inviteCode,
      job_status: z
        .boolean()
        .optional()
        .describe('Get the status of the update job instead of the users'),
    },
    run: (rest, { code, job_status }) =>
      rest.request('GET', `/invites/${code}/target-users${job_status ? '/job-status' : ''}`),
  }),
  defineTool({
    name: 'discord_set_invite_target_users',
    toolset: 'invites',
    command: ['invite', 'set-target-users'],
    title: 'Replace who an invite is for',
    description:
      'Replace the users an invite is limited to with those in a CSV file of user IDs, given as a data:text/csv data URI. Discord updates them in a background job.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /invites/{code}/target-users'],
    input: {
      code: inviteCode,
      target_users_file: dataUri(['text/csv'], 'User IDs as CSV, such as data:text/csv;base64,...'),
    },
    run: (rest, { code, target_users_file }) =>
      rest.request('PUT', `/invites/${code}/target-users`, {
        form: { target_users_file: dataUriToFile(target_users_file, 'target-users') },
      }),
  }),
  defineTool({
    name: 'discord_add_invite_target_users',
    toolset: 'invites',
    command: ['invite', 'add-target-users'],
    title: 'Let users use an invite',
    description: 'Add users to those an invite is limited to: one user, or several at once.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'PUT /invites/{code}/target-users/{user_id}',
      'POST /invites/{code}/target-users/bulk-add',
    ],
    input: {
      code: inviteCode,
      user_ids: z
        .array(snowflake('User'))
        .min(1)
        .max(1000)
        .describe('Users who may use the invite from now on'),
    },
    run: (rest, { code, user_ids }) => {
      const path = `/invites/${code}/target-users`
      const [only] = user_ids
      return user_ids.length === 1 && only !== undefined
        ? rest.request('PUT', `${path}/${only}`)
        : rest.request('POST', `${path}/bulk-add`, { body: { user_ids } })
    },
  }),
  defineTool({
    name: 'discord_remove_invite_target_users',
    toolset: 'invites',
    command: ['invite', 'remove-target-users'],
    title: 'Stop users using an invite',
    description: 'Remove users from those an invite is limited to: one user, or several at once.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'DELETE /invites/{code}/target-users/{user_id}',
      'POST /invites/{code}/target-users/bulk-delete',
    ],
    input: {
      code: inviteCode,
      user_ids: z
        .array(snowflake('User'))
        .min(1)
        .max(1000)
        .describe('Users who may no longer use the invite'),
    },
    run: (rest, { code, user_ids }) => {
      const path = `/invites/${code}/target-users`
      const [only] = user_ids
      return user_ids.length === 1 && only !== undefined
        ? rest.request('DELETE', `${path}/${only}`)
        : rest.request('POST', `${path}/bulk-delete`, { body: { user_ids } })
    },
  }),
]
