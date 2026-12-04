import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const CHANNEL_TYPES = {
  text: 0,
  voice: 2,
  category: 4,
  announcement: 5,
  stage: 13,
  forum: 15,
  media: 16,
} as const

const channelSettings = {
  topic: z.string().max(4096).optional().describe('Channel topic (1024 characters outside forums)'),
  parent_id: snowflake('Category')
    .nullable()
    .optional()
    .describe('Category to put it in; null for none'),
  nsfw: z.boolean().optional(),
  rate_limit_per_user: z
    .int()
    .min(0)
    .max(21600)
    .optional()
    .describe('Slowmode: seconds a member waits between messages'),
  position: z.int().min(0).optional(),
}

const permissionBits = z
  .string()
  .regex(/^\d+$/)
  .describe('Permission bit set as a decimal string, such as "1024" for View Channel')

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
    run: (rest, { guild_id, type = 'text', reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/channels`, {
        body: { ...body, type: CHANNEL_TYPES[type] },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_edit_channel',
    toolset: 'channels-admin',
    command: ['channel', 'edit'],
    title: 'Edit a channel',
    description: 'Change the name or settings of a channel. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /channels/{channel_id}'],
    input: {
      channel_id: snowflake('Channel'),
      name: z.string().min(1).max(100).optional(),
      ...channelSettings,
      reason: auditLogReason,
    },
    run: (rest, { channel_id, reason, ...body }) =>
      rest.request('PATCH', `/channels/${channel_id}`, { body, reason }),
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
      target_type: z.enum(['role', 'member']),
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
      target_type: z.enum(['role', 'member']),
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
        .min(1),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, positions, reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/channels`, { body: positions, reason }),
  }),
]
