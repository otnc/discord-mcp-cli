import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const roleSettings = {
  permissions: z
    .string()
    .regex(/^\d+$/)
    .optional()
    .describe('Permission bit set as a decimal string'),
  color: z
    .int()
    .min(0)
    .max(0xffffff)
    .optional()
    .describe('RGB color as an integer, such as 16711680'),
  hoist: z.boolean().optional().describe('Show members with this role separately'),
  mentionable: z.boolean().optional(),
}

const memberRole = {
  guild_id: snowflake('Guild'),
  user_id: snowflake('User'),
  role_id: snowflake('Role'),
  reason: auditLogReason,
}

export const roleTools = [
  defineTool({
    name: 'discord_create_role',
    toolset: 'roles',
    command: ['role', 'create'],
    title: 'Create a role',
    description: 'Create a role in a guild. Needs the Manage Roles permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/roles'],
    input: {
      guild_id: snowflake('Guild'),
      name: z.string().min(1).max(100),
      ...roleSettings,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/roles`, { body, reason }),
  }),
  defineTool({
    name: 'discord_edit_role',
    toolset: 'roles',
    command: ['role', 'edit'],
    title: 'Edit a role',
    description: 'Change a role. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/roles/{role_id}'],
    input: {
      guild_id: snowflake('Guild'),
      role_id: snowflake('Role'),
      name: z.string().min(1).max(100).optional(),
      ...roleSettings,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, role_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/roles/${role_id}`, { body, reason }),
  }),
  defineTool({
    name: 'discord_delete_role',
    toolset: 'roles',
    command: ['role', 'delete'],
    title: 'Delete a role',
    description: 'Delete a role, removing it from every member.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/roles/{role_id}'],
    input: { guild_id: snowflake('Guild'), role_id: snowflake('Role'), reason: auditLogReason },
    run: (rest, { guild_id, role_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/roles/${role_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_add_member_role',
    toolset: 'roles',
    command: ['member', 'add-role'],
    title: 'Give a member a role',
    description: 'Add a role to a guild member.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/members/{user_id}/roles/{role_id}'],
    input: memberRole,
    run: (rest, { guild_id, user_id, role_id, reason }) =>
      rest.request('PUT', `/guilds/${guild_id}/members/${user_id}/roles/${role_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_remove_member_role',
    toolset: 'roles',
    command: ['member', 'remove-role'],
    title: 'Take a role from a member',
    description: 'Remove a role from a guild member.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /guilds/{guild_id}/members/{user_id}/roles/{role_id}'],
    input: memberRole,
    run: (rest, { guild_id, user_id, role_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/members/${user_id}/roles/${role_id}`, {
        reason,
      }),
  }),
]
