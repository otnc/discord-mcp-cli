import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, imageDataUri, snowflake, USER_ONLY } from '../fields'

const NOTIFICATION_LEVELS = { all: 0, mentions: 1, nothing: 2 } as const
const INDEFINITE = -1

export const guildMembershipTools = [
  defineTool({
    name: 'discord_accept_invite',
    toolset: 'guild-membership',
    command: ['invite', 'accept'],
    title: 'Join a guild with an invite',
    description:
      'Join the guild or group DM an invite leads to. Joining many guilds quickly can get the account flagged.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /invites/{code}'],
    input: {
      code: z
        .string()
        .regex(/^[\w-]+$/)
        .describe('Invite code, such as abc123'),
    },
    run: (rest, { code }) => rest.request('POST', `/invites/${code}`, { body: {} }),
  }),
  defineTool({
    name: 'discord_leave_guild',
    toolset: 'guild-membership',
    command: ['guild', 'leave'],
    title: 'Leave a guild',
    description: 'Leave a guild. Getting back in needs a new invite.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /users/@me/guilds/{guild_id}'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('DELETE', `/users/@me/guilds/${guild_id}`, { body: { lurking: false } }),
  }),
  defineTool({
    name: 'discord_set_my_nickname',
    toolset: 'guild-membership',
    command: ['guild', 'set-nickname'],
    title: 'Set your nickname and guild profile',
    description:
      'Set your own nickname in a guild, and for a bot its guild avatar, banner and bio. Fields left out stay as they are; null clears one.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/members/@me'],
    input: {
      guild_id: snowflake('Guild'),
      nick: z.string().min(1).max(32).nullable().optional(),
      avatar: imageDataUri.nullable().optional().describe('Avatar in this guild (bots only)'),
      banner: imageDataUri.nullable().optional().describe('Banner in this guild (bots only)'),
      bio: z.string().max(300).nullable().optional().describe('About me in this guild (bots only)'),
    },
    run: (rest, { guild_id, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/members/@me`, { body }),
  }),
  defineTool({
    name: 'discord_edit_guild_notifications',
    toolset: 'guild-membership',
    command: ['guild', 'set-notifications'],
    title: 'Mute a guild or change its notifications',
    description:
      'Mute or unmute a guild for yourself, or change which messages notify you. Fields left out stay as they are.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me/guilds/{guild_id}/settings'],
    input: {
      guild_id: snowflake('Guild'),
      muted: z.boolean().optional(),
      mute_minutes: z
        .int()
        .positive()
        .optional()
        .describe(
          'With muted: true, unmute after this many minutes; leave out to mute until unmuted',
        ),
      notifications: z
        .enum(['all', 'mentions', 'nothing'])
        .optional()
        .describe('Which messages notify you'),
      suppress_everyone: z.boolean().optional().describe('Ignore @everyone and @here'),
      suppress_roles: z.boolean().optional().describe('Ignore role mentions'),
    },
    run: (rest, { guild_id, muted, mute_minutes, notifications, ...settings }) => {
      if (mute_minutes !== undefined && muted !== true) {
        throw new Error('mute_minutes needs muted: true.')
      }
      const mute_config = muted
        ? {
            selected_time_window: mute_minutes === undefined ? INDEFINITE : mute_minutes * 60,
            end_time:
              mute_minutes === undefined
                ? null
                : new Date(Date.now() + mute_minutes * 60_000).toISOString(),
          }
        : undefined
      return rest.request('PATCH', `/users/@me/guilds/${guild_id}/settings`, {
        body: {
          ...settings,
          muted,
          mute_config,
          message_notifications:
            notifications === undefined ? undefined : NOTIFICATION_LEVELS[notifications],
        },
      })
    },
  }),
]
