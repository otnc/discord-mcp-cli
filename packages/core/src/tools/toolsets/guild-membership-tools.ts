import { z } from 'zod'
import { defineTool } from '../define-tool'
import {
  BOT_OR_USER,
  displayNameStyle,
  imageDataUri,
  profileTheme,
  snowflake,
  USER_ONLY,
} from '../fields'

const NOTIFICATION_LEVELS = { all: 0, mentions: 1, nothing: 2, guild_default: 3 } as const
const INDEFINITE = -1

const muteMinutes = z
  .int()
  .positive()
  .optional()
  .describe('With muted: true, unmute after this many minutes; leave out to mute until unmuted')

/** The mute_config Discord keeps with a mute, or undefined when nothing is muted. */
const muteConfig = (muted: boolean | undefined, minutes: number | undefined) => {
  if (minutes !== undefined && muted !== true) throw new Error('mute_minutes needs muted: true.')
  if (!muted) return undefined
  return {
    selected_time_window: minutes === undefined ? INDEFINITE : minutes * 60,
    end_time: minutes === undefined ? null : new Date(Date.now() + minutes * 60_000).toISOString(),
  }
}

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
    description:
      'Leave a guild. Getting back in needs a new invite, or discord_join_guild for a guild in Server Discovery.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /users/@me/guilds/{guild_id}'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('DELETE', `/users/@me/guilds/${guild_id}`, { body: { lurking: false } }),
  }),
  defineTool({
    name: 'discord_join_guild',
    toolset: 'guild-membership',
    command: ['guild', 'join'],
    title: 'Join a public guild',
    description:
      'Join a guild in Server Discovery without an invite. A guild that screens new members lets you in as pending until you submit its form with discord_submit_join_request. Discord may ask for a CAPTCHA, which this tool cannot solve.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/members/@me'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('PUT', `/guilds/${guild_id}/members/@me`),
  }),
  defineTool({
    name: 'discord_answer_onboarding',
    toolset: 'guild-membership',
    command: ['guild', 'answer-onboarding'],
    title: 'Answer onboarding',
    description:
      "Choose your answers to a guild's onboarding questions, which give you roles and channels. Option IDs come from discord_get_onboarding. The answers replace your earlier ones.",
    profileTypes: USER_ONLY,
    access: 'write',
    routes: [
      'POST /guilds/{guild_id}/onboarding-responses',
      'PUT /guilds/{guild_id}/onboarding-responses',
    ],
    input: {
      guild_id: snowflake('Guild'),
      option_ids: z
        .array(snowflake('Onboarding option'))
        .max(750)
        .describe('Every option you choose, across all questions'),
      first_time: z
        .boolean()
        .optional()
        .describe(
          'true when answering for the first time after joining, false (default) to change the answers',
        ),
    },
    run: (rest, { guild_id, option_ids, first_time }) =>
      rest.request(first_time ? 'POST' : 'PUT', `/guilds/${guild_id}/onboarding-responses`, {
        body: { onboarding_responses: option_ids },
      }),
  }),
  defineTool({
    name: 'discord_set_my_nickname',
    toolset: 'guild-membership',
    command: ['guild', 'set-nickname'],
    title: 'Edit your guild profile',
    description:
      'Change your own nickname, pronouns, avatar, banner, bio or display name style in one guild. The avatar, banner, bio and display name style need Nitro on a user account. Fields left out stay as they are; null clears one. discord_edit_guild_profile sets the colors and profile effect.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/members/@me'],
    input: {
      guild_id: snowflake('Guild'),
      nick: z
        .string()
        .min(1)
        .max(32)
        .nullable()
        .optional()
        .describe('Nickname in this guild; needs Change Nickname'),
      pronouns: z.string().max(40).nullable().optional().describe('Pronouns in this guild'),
      avatar: imageDataUri
        .nullable()
        .optional()
        .describe('Avatar in this guild; a user account needs Nitro'),
      avatar_description: z
        .string()
        .max(1024)
        .nullable()
        .optional()
        .describe('Description of the new guild avatar'),
      avatar_id: z
        .string()
        .min(1)
        .optional()
        .describe('ID of a recent avatar to use in this guild, from discord_list_recent_avatars'),
      banner: imageDataUri
        .nullable()
        .optional()
        .describe('Banner in this guild; a user account needs Nitro'),
      bio: z
        .string()
        .max(300)
        .nullable()
        .optional()
        .describe('About me in this guild; a user account needs Nitro'),
      ...displayNameStyle,
    },
    run: (rest, { guild_id, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/members/@me`, { body }),
  }),
  defineTool({
    name: 'discord_edit_guild_profile',
    toolset: 'guild-membership',
    command: ['guild', 'edit-profile'],
    title: 'Edit your guild profile colors',
    description:
      'Change your banner color, theme colors or profile effect in one guild; they need Nitro. Fields left out stay as they are; null clears one. discord_set_my_nickname changes the nickname, avatar, banner, bio and pronouns.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/profile/@me'],
    input: { guild_id: snowflake('Guild'), ...profileTheme },
    run: (rest, { guild_id, ...body }) => {
      if (Object.keys(body).length === 0) throw new Error('Give at least one field to change.')
      return rest.request('PATCH', `/guilds/${guild_id}/profile/@me`, { body })
    },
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
      muted: z.boolean().optional().describe('true mutes the guild for you, false unmutes it'),
      mute_minutes: muteMinutes,
      notifications: z
        .enum(['all', 'mentions', 'nothing'])
        .optional()
        .describe('Which messages notify you'),
      suppress_everyone: z.boolean().optional().describe('Ignore @everyone and @here'),
      suppress_roles: z.boolean().optional().describe('Ignore role mentions'),
      mobile_push: z.boolean().optional().describe('Send push notifications to your phone'),
      hide_muted_channels: z
        .boolean()
        .optional()
        .describe('Hide muted channels from the channel list'),
      mute_scheduled_events: z
        .boolean()
        .optional()
        .describe('Mute notifications about new scheduled events'),
      highlights: z
        .enum(['on', 'off'])
        .optional()
        .describe('Whether Discord notifies you of highlights, popular messages you missed'),
    },
    run: (rest, { guild_id, muted, mute_minutes, notifications, highlights, ...settings }) =>
      rest.request('PATCH', `/users/@me/guilds/${guild_id}/settings`, {
        body: {
          ...settings,
          muted,
          mute_config: muteConfig(muted, mute_minutes),
          message_notifications:
            notifications === undefined ? undefined : NOTIFICATION_LEVELS[notifications],
          notify_highlights: highlights === undefined ? undefined : highlights === 'on' ? 2 : 1,
        },
      }),
  }),
  defineTool({
    name: 'discord_edit_channel_notifications',
    toolset: 'guild-membership',
    command: ['channel', 'set-notifications'],
    title: 'Mute a channel or change its notifications',
    description:
      'Mute or unmute one channel, DM or category for yourself, change which of its messages notify you, or collapse a category. Fields left out stay as they are.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me/guilds/{guild_id}/settings'],
    input: {
      guild_id: snowflake('Guild')
        .optional()
        .describe('The guild of the channel; leave out for a DM'),
      channel_id: snowflake('Channel, DM or category'),
      muted: z.boolean().optional().describe('true mutes the channel for you, false unmutes it'),
      mute_minutes: muteMinutes,
      notifications: z
        .enum(['all', 'mentions', 'nothing', 'guild_default'])
        .optional()
        .describe('Which messages notify you; guild_default follows the guild setting'),
      collapsed: z.boolean().optional().describe('Collapse a category in the channel list'),
    },
    run: (rest, { guild_id, channel_id, muted, mute_minutes, notifications, collapsed }) =>
      rest.request('PATCH', `/users/@me/guilds/${guild_id ?? '@me'}/settings`, {
        body: {
          channel_overrides: {
            [channel_id]: {
              muted,
              mute_config: muteConfig(muted, mute_minutes),
              message_notifications:
                notifications === undefined ? undefined : NOTIFICATION_LEVELS[notifications],
              collapsed,
            },
          },
        },
      }),
  }),
]
