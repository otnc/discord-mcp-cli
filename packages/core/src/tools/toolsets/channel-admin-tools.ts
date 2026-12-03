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
]
