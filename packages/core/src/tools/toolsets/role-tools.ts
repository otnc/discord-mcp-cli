import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, imageDataUri, snowflake, USER_ONLY } from '../fields'

const rgb = z.int().min(0).max(0xffffff)

const roleSettings = {
  description: z
    .string()
    .max(90)
    .nullable()
    .optional()
    .describe('Description of the role, up to 90 characters; null removes it'),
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
  colors: z
    .strictObject({
      primary_color: rgb,
      secondary_color: rgb.nullable().optional().describe('Second color of a gradient'),
      tertiary_color: rgb.nullable().optional().describe('Third color of a holographic style'),
    })
    .optional()
    .describe('Gradient colors as RGB integers, which need the guild to have enhanced role colors'),
  icon: imageDataUri
    .nullable()
    .optional()
    .describe('Role icon, which needs the guild to have role icons; null removes it'),
  unicode_emoji: z
    .string()
    .max(100)
    .nullable()
    .optional()
    .describe('A Unicode emoji shown as the role icon, such as 🛡️'),
  hoist: z.boolean().optional().describe('Show members with this role separately'),
  mentionable: z.boolean().optional().describe('Let everyone mention the role'),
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
  defineTool({
    name: 'discord_get_role',
    toolset: 'roles',
    command: ['role', 'get'],
    title: 'Get a role',
    description: 'Get one role of a guild.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/roles/{role_id}'],
    input: { guild_id: snowflake('Guild'), role_id: snowflake('Role') },
    run: (rest, { guild_id, role_id }) =>
      rest.request('GET', `/guilds/${guild_id}/roles/${role_id}`),
  }),
  defineTool({
    name: 'discord_count_role_members',
    toolset: 'roles',
    command: ['role', 'member-counts'],
    title: 'Count members per role',
    description: 'Get how many members have each role, as a map from role ID to count.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/roles/member-counts'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/roles/member-counts`),
  }),
  defineTool({
    name: 'discord_move_roles',
    toolset: 'roles',
    command: ['role', 'move'],
    title: 'Reorder roles',
    description:
      'Change the positions of roles; a higher position ranks higher. Returns every role of the guild. Needs Manage Roles.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/roles'],
    input: {
      guild_id: snowflake('Guild'),
      positions: z
        .array(z.strictObject({ id: snowflake('Role'), position: z.int().min(0).nullable() }))
        .min(1)
        .describe('The roles to move, each with its new position; a higher position ranks higher'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, positions, reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/roles`, { body: positions, reason }),
  }),
  defineTool({
    name: 'discord_get_guild_permissions',
    toolset: 'roles',
    command: ['role', 'permissions'],
    title: 'Get permissions in a guild',
    description:
      'Get the guild-wide permissions of a member, from all their roles, or of one role, as a decimal bit set.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /guilds/{guild_id}/permissions/member/{user_id}',
      'GET /guilds/{guild_id}/permissions/role/{role_id}',
    ],
    input: {
      guild_id: snowflake('Guild'),
      target_id: snowflake('Role or user'),
      target_type: z.enum(['role', 'member']).describe('Whether target_id is a role or a user'),
    },
    run: (rest, { guild_id, target_id, target_type }) =>
      rest.request('GET', `/guilds/${guild_id}/permissions/${target_type}/${target_id}`),
  }),
  defineTool({
    name: 'discord_list_role_member_ids',
    toolset: 'roles',
    command: ['role', 'member-ids'],
    title: 'List the members of a role',
    description:
      'List the IDs of up to 100 members who have a role. Returns nothing for the @everyone role.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/roles/{role_id}/member-ids'],
    input: { guild_id: snowflake('Guild'), role_id: snowflake('Role') },
    run: (rest, { guild_id, role_id }) =>
      rest.request('GET', `/guilds/${guild_id}/roles/${role_id}/member-ids`),
  }),
  defineTool({
    name: 'discord_add_role_members',
    toolset: 'roles',
    command: ['role', 'add-members'],
    title: 'Give a role to several members',
    description:
      'Give a role to up to 30 members in one call. Returns the updated members by ID. Needs Manage Roles.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/roles/{role_id}/members'],
    input: {
      guild_id: snowflake('Guild'),
      role_id: snowflake('Role'),
      member_ids: z.array(snowflake('Member')).min(1).max(30).describe('1 to 30 members'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, role_id, member_ids, reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/roles/${role_id}/members`, {
        body: { member_ids },
        reason,
      }),
  }),
]
