import { z } from 'zod'
import { defineTool } from '../define-tool'
import {
  auditLogReason,
  autoArchiveDuration,
  BOT_OR_USER,
  imageDataUri,
  snowflake,
} from '../fields'

const CHANNEL_TYPES = {
  text: 0,
  voice: 2,
  category: 4,
  announcement: 5,
  stage: 13,
  forum: 15,
  media: 16,
} as const

const OVERWRITE_TYPES = { role: 0, member: 1 } as const
const VIDEO_QUALITY_MODES = { auto: 1, full: 2 } as const
const SORT_ORDERS = { latest_activity: 0, creation_date: 1 } as const
const FORUM_LAYOUTS = { not_set: 0, list: 1, gallery: 2 } as const
const CHANNEL_FLAGS = {
  PINNED: 1 << 1,
  REQUIRE_TAG: 1 << 4,
  HIDE_MEDIA_DOWNLOAD_OPTIONS: 1 << 15,
} as const

const keysOf = <T extends Record<string, unknown>>(values: T) =>
  z.enum(Object.keys(values) as [keyof T & string])

const permissionBits = z
  .string()
  .regex(/^\d+$/)
  .describe('Permission bit set as a decimal string, such as "1024" for View Channel')

const emojiFields = {
  emoji_id: snowflake('Custom emoji').nullable().optional(),
  emoji_name: z.string().max(100).nullable().optional().describe('A Unicode emoji such as 👍'),
}

const forumTag = {
  name: z.string().min(1).max(50).describe('Tag name'),
  moderated: z
    .boolean()
    .optional()
    .describe('Only members with Manage Threads can add it to or remove it from posts'),
  emoji_id: emojiFields.emoji_id.describe(
    'Custom emoji shown with the tag; set this or emoji_name',
  ),
  emoji_name: emojiFields.emoji_name,
}

const channelSettings = {
  topic: z.string().max(4096).optional().describe('Channel topic (1024 characters outside forums)'),
  parent_id: snowflake('Category')
    .nullable()
    .optional()
    .describe('Category to put it in; null for none'),
  nsfw: z.boolean().optional().describe('Mark the channel age-restricted'),
  rate_limit_per_user: z
    .int()
    .min(0)
    .max(21600)
    .optional()
    .describe('Slowmode: seconds a member waits between messages'),
  position: z
    .int()
    .min(0)
    .optional()
    .describe('Sorting position among channels of the same kind; lower comes first'),
  permission_overwrites: z
    .array(
      z.strictObject({
        id: snowflake('Role or user'),
        type: keysOf(OVERWRITE_TYPES),
        allow: permissionBits.optional(),
        deny: permissionBits.optional(),
      }),
    )
    .max(100)
    .optional()
    .describe(
      'Every permission overwrite of the channel, replacing the current ones. A private channel denies View Channel ("1024") to the @everyone role, whose ID is the guild ID',
    ),
  bitrate: z.int().min(8000).optional().describe('Voice bitrate in bits per second'),
  user_limit: z.int().min(0).optional().describe('Most users in a voice channel; 0 for no limit'),
  rtc_region: z
    .string()
    .nullable()
    .optional()
    .describe('Voice region ID, such as japan; null to choose automatically'),
  video_quality_mode: keysOf(VIDEO_QUALITY_MODES)
    .optional()
    .describe('Camera video quality in voice: auto lets Discord choose, full is 720p'),
  available_tags: z
    .array(
      z.strictObject({
        id: snowflake('Forum tag')
          .optional()
          .describe('Keeps an existing tag; leave out for a new one'),
        name: z.string().min(1).max(50),
        moderated: z.boolean().optional().describe('Only moderators can apply it'),
        ...emojiFields,
      }),
    )
    .max(20)
    .optional()
    .describe('Every tag of a forum or media channel, replacing the current ones'),
  default_reaction_emoji: z
    .strictObject(emojiFields)
    .nullable()
    .optional()
    .describe('Reaction shown on forum and media posts; null for none'),
  default_thread_rate_limit_per_user: z
    .int()
    .min(0)
    .max(21600)
    .optional()
    .describe('Slowmode of new threads, in seconds'),
  default_sort_order: keysOf(SORT_ORDERS)
    .nullable()
    .optional()
    .describe('How forum and media posts are sorted by default; null lets each member choose'),
  default_forum_layout: keysOf(FORUM_LAYOUTS)
    .optional()
    .describe('How a forum shows its posts by default: as a list or a gallery'),
  default_tag_setting: z
    .enum(['match_some', 'match_all'])
    .optional()
    .describe('Whether a tag search shows posts with any or all of the tags'),
  default_auto_archive_duration: autoArchiveDuration
    .optional()
    .describe('Minutes of inactivity before new threads are archived'),
}

type ChannelSettings = z.infer<z.ZodObject<typeof channelSettings>>

const settingsBody = ({
  permission_overwrites,
  video_quality_mode,
  default_sort_order,
  default_forum_layout,
  ...settings
}: ChannelSettings) => ({
  ...settings,
  permission_overwrites: permission_overwrites?.map(({ type, ...overwrite }) => ({
    ...overwrite,
    type: OVERWRITE_TYPES[type],
  })),
  video_quality_mode: video_quality_mode && VIDEO_QUALITY_MODES[video_quality_mode],
  default_sort_order: default_sort_order && SORT_ORDERS[default_sort_order],
  default_forum_layout: default_forum_layout && FORUM_LAYOUTS[default_forum_layout],
})

export const channelAdminTools = [
  defineTool({
    name: 'discord_create_channel',
    toolset: 'channels-admin',
    command: ['channel', 'create'],
    title: 'Create a channel',
    description: 'Create a channel or category in a guild. Needs the Manage Channels permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/channels'],
    input: {
      guild_id: snowflake('Guild'),
      name: z.string().min(1).max(100),
      type: z
        .enum(Object.keys(CHANNEL_TYPES) as [keyof typeof CHANNEL_TYPES])
        .optional()
        .describe('Defaults to text'),
      ...channelSettings,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, name, type = 'text', reason, ...settings }) =>
      rest.request('POST', `/guilds/${guild_id}/channels`, {
        body: { name, type: CHANNEL_TYPES[type], ...settingsBody(settings) },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_edit_channel',
    toolset: 'channels-admin',
    command: ['channel', 'edit'],
    title: 'Edit a channel',
    description:
      'Change the name or settings of a channel or thread, such as archiving, locking or reopening a thread. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /channels/{channel_id}'],
    input: {
      channel_id: snowflake('Channel'),
      name: z.string().min(1).max(100).optional(),
      type: z
        .enum(['text', 'announcement'])
        .optional()
        .describe('Convert a text channel to an announcement channel or back'),
      ...channelSettings,
      flags: z
        .array(keysOf(CHANNEL_FLAGS))
        .optional()
        .describe(
          'Every channel flag to set, replacing the current ones: PINNED pins a forum post, REQUIRE_TAG makes forum posts need a tag, HIDE_MEDIA_DOWNLOAD_OPTIONS hides download options in a media channel',
        ),
      archived: z.boolean().optional().describe('Archive or reopen a thread'),
      locked: z.boolean().optional().describe('Lock a thread so only moderators can reopen it'),
      invitable: z
        .boolean()
        .optional()
        .describe('Whether members who are not moderators can add others to a private thread'),
      auto_archive_duration: autoArchiveDuration.optional(),
      applied_tags: z
        .array(snowflake('Forum tag'))
        .max(5)
        .optional()
        .describe('Every tag of a forum or media post, replacing the current ones'),
      icon: imageDataUri.nullable().optional().describe('Icon of a group DM; null to remove it'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, type, flags, reason, ...settings }) =>
      rest.request('PATCH', `/channels/${channel_id}`, {
        body: {
          ...settingsBody(settings),
          type: type && CHANNEL_TYPES[type],
          flags: flags?.reduce((bits, flag) => bits | CHANNEL_FLAGS[flag], 0),
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_delete_channel',
    toolset: 'channels-admin',
    command: ['channel', 'delete'],
    title: 'Delete a channel',
    description:
      'Delete a guild channel, category or thread, with all its messages. This cannot be undone.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /channels/{channel_id}'],
    input: { channel_id: snowflake('Channel'), reason: auditLogReason },
    run: (rest, { channel_id, reason }) =>
      rest.request('DELETE', `/channels/${channel_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_set_channel_permissions',
    toolset: 'channels-admin',
    command: ['channel', 'set-permissions'],
    title: 'Set channel permissions',
    description:
      'Allow or deny permissions for a role or member in one channel, replacing the previous overwrite for them.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/permissions/{overwrite_id}'],
    input: {
      channel_id: snowflake('Channel'),
      target_id: snowflake('Role or user'),
      target_type: z.enum(['role', 'member']).describe('Whether target_id is a role or a user'),
      allow: permissionBits.optional(),
      deny: permissionBits.optional(),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, target_id, target_type, allow, deny, reason }) =>
      rest.request('PUT', `/channels/${channel_id}/permissions/${target_id}`, {
        body: { type: target_type === 'role' ? 0 : 1, allow, deny },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_delete_channel_permissions',
    toolset: 'channels-admin',
    command: ['channel', 'delete-permissions'],
    title: 'Delete a channel permission overwrite',
    description:
      'Remove the permission overwrite of a role or member in one channel, so the guild permissions apply again.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /channels/{channel_id}/permissions/{overwrite_id}'],
    input: {
      channel_id: snowflake('Channel'),
      target_id: snowflake('Role or user'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, target_id, reason }) =>
      rest.request('DELETE', `/channels/${channel_id}/permissions/${target_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_get_channel_permissions',
    toolset: 'channels-admin',
    command: ['channel', 'permissions'],
    title: 'Get permissions in a channel',
    description:
      "Get the permissions a member or role has in one channel, after the guild roles and the channel's overwrites, as a decimal bit set. implicit: false returns them without Discord's implicit rules, such as Administrator granting everything.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /channels/{channel_id}/permissions/member/{user_id}',
      'GET /channels/{channel_id}/permissions/role/{role_id}',
    ],
    input: {
      channel_id: snowflake('Channel'),
      target_id: snowflake('Role or user'),
      target_type: z.enum(['role', 'member']).describe('Whether target_id is a role or a user'),
      implicit: z.boolean().optional().describe('Apply the implicit rules; true by default'),
    },
    run: (rest, { channel_id, target_id, target_type, implicit }) =>
      rest.request('GET', `/channels/${channel_id}/permissions/${target_type}/${target_id}`, {
        query: { implicit },
      }),
  }),
  defineTool({
    name: 'discord_follow_channel',
    toolset: 'channels-admin',
    command: ['channel', 'follow'],
    title: 'Follow an announcement channel',
    description:
      'Make an announcement channel publish its messages into another channel, through a webhook Discord creates there. Needs Manage Webhooks in the target channel.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/followers'],
    input: {
      channel_id: snowflake('Announcement channel'),
      webhook_channel_id: snowflake('Channel to publish into'),
    },
    run: (rest, { channel_id, webhook_channel_id }) =>
      rest.request('POST', `/channels/${channel_id}/followers`, { body: { webhook_channel_id } }),
  }),
  defineTool({
    name: 'discord_set_voice_channel_status',
    toolset: 'channels-admin',
    command: ['channel', 'set-voice-status'],
    title: 'Set a voice channel status',
    description:
      'Set the status text shown under a voice channel, or clear it with null. Needs to be connected to the channel, or Manage Channels.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/voice-status'],
    input: {
      channel_id: snowflake('Voice channel'),
      status: z.string().max(500).nullable().describe('The status text, or null to clear it'),
    },
    run: (rest, { channel_id, status }) =>
      rest.request('PUT', `/channels/${channel_id}/voice-status`, { body: { status } }),
  }),
  defineTool({
    name: 'discord_move_channels',
    toolset: 'channels-admin',
    command: ['channel', 'move'],
    title: 'Reorder channels',
    description:
      'Change the positions of channels, or move them into another category. lock_permissions syncs a moved channel with its new category. Needs Manage Channels.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/channels'],
    input: {
      guild_id: snowflake('Guild'),
      positions: z
        .array(
          z.strictObject({
            id: snowflake('Channel'),
            position: z.int().min(0).nullable().optional(),
            parent_id: snowflake('Category').nullable().optional(),
            lock_permissions: z.boolean().optional(),
          }),
        )
        .min(1)
        .describe(
          'The channels to move, each with its new position among channels of the same kind (lower comes first) or its new category, null for none',
        ),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, positions, reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/channels`, { body: positions, reason }),
  }),
  defineTool({
    name: 'discord_create_forum_tag',
    toolset: 'channels-admin',
    command: ['channel', 'create-tag'],
    title: 'Add a forum tag',
    description:
      'Add one tag to a forum or media channel, leaving its other tags as they are. Returns the channel. Needs Manage Channels.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/tags'],
    input: { channel_id: snowflake('Forum or media channel'), ...forumTag, reason: auditLogReason },
    run: (rest, { channel_id, reason, ...tag }) =>
      rest.request('POST', `/channels/${channel_id}/tags`, { body: tag, reason }),
  }),
  defineTool({
    name: 'discord_edit_forum_tag',
    toolset: 'channels-admin',
    command: ['channel', 'edit-tag'],
    title: 'Replace a forum tag',
    description:
      'Replace one tag of a forum or media channel, leaving its other tags as they are. Fields left out are reset rather than kept. Returns the channel. Needs Manage Channels.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/tags/{tag_id}'],
    input: {
      channel_id: snowflake('Forum or media channel'),
      tag_id: snowflake('Forum tag'),
      ...forumTag,
      reason: auditLogReason,
    },
    run: (rest, { channel_id, tag_id, reason, ...tag }) =>
      rest.request('PUT', `/channels/${channel_id}/tags/${tag_id}`, { body: tag, reason }),
  }),
  defineTool({
    name: 'discord_delete_forum_tag',
    toolset: 'channels-admin',
    command: ['channel', 'delete-tag'],
    title: 'Delete a forum tag',
    description:
      'Delete one tag of a forum or media channel, leaving its other tags as they are. Returns the channel. Needs Manage Channels.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /channels/{channel_id}/tags/{tag_id}'],
    input: {
      channel_id: snowflake('Forum or media channel'),
      tag_id: snowflake('Forum tag'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, tag_id, reason }) =>
      rest.request('DELETE', `/channels/${channel_id}/tags/${tag_id}`, { reason }),
  }),
]
