import { z } from 'zod'
import { defineTool } from '../define-tool'
import {
  auditLogReason,
  BOT_OR_USER,
  bypassesVerification,
  memberFlags,
  snowflake,
} from '../fields'

/** Discord caps a timeout at 28 days. */
const MAX_TIMEOUT_MINUTES = 28 * 24 * 60
const MAX_BAN_MESSAGE_DELETE_SECONDS = 7 * 24 * 60 * 60

export const moderationTools = [
  defineTool({
    name: 'discord_timeout_member',
    toolset: 'moderation',
    command: ['member', 'timeout'],
    title: 'Time out a member',
    description:
      'Stop a member from sending messages, reacting and joining voice for some minutes, up to 28 days. 0 lifts a timeout. Needs the Moderate Members permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/members/{user_id}'],
    input: {
      guild_id: snowflake('Guild'),
      user_id: snowflake('User'),
      minutes: z
        .int()
        .min(0)
        .max(MAX_TIMEOUT_MINUTES)
        .describe('Minutes from now until the timeout ends, up to 40320 (28 days); 0 lifts it'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, user_id, minutes, reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/members/${user_id}`, {
        body: {
          communication_disabled_until:
            minutes === 0 ? null : new Date(Date.now() + minutes * 60_000).toISOString(),
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_edit_member',
    toolset: 'moderation',
    command: ['member', 'edit'],
    title: 'Edit a member',
    description:
      "Change a member's nickname or replace all their roles in one call. Fields left out stay as they are. Needs Manage Nicknames for the nickname and Manage Roles for roles.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/members/{user_id}'],
    input: {
      guild_id: snowflake('Guild'),
      user_id: snowflake('User'),
      nick: z.string().min(1).max(32).nullable().optional().describe('Nickname; null clears it'),
      roles: z
        .array(snowflake('Role'))
        .optional()
        .describe('Every role the member should have, replacing the current ones'),
      bypasses_verification: bypassesVerification,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, user_id, bypasses_verification, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/members/${user_id}`, {
        body: { ...body, flags: memberFlags(bypasses_verification) },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_kick_member',
    toolset: 'moderation',
    command: ['member', 'kick'],
    title: 'Kick a member',
    description: 'Remove a member from a guild. They can rejoin with an invite.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/members/{user_id}'],
    input: { guild_id: snowflake('Guild'), user_id: snowflake('User'), reason: auditLogReason },
    run: (rest, { guild_id, user_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/members/${user_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_ban_member',
    toolset: 'moderation',
    command: ['ban', 'add'],
    title: 'Ban a user',
    description:
      'Ban a user from a guild, optionally deleting their recent messages. Works for users who are not members too.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['PUT /guilds/{guild_id}/bans/{user_id}'],
    input: {
      guild_id: snowflake('Guild'),
      user_id: snowflake('User'),
      delete_message_seconds: z
        .int()
        .min(0)
        .max(MAX_BAN_MESSAGE_DELETE_SECONDS)
        .optional()
        .describe('Delete their messages from this many past seconds, up to 7 days'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, user_id, delete_message_seconds, reason }) =>
      rest.request('PUT', `/guilds/${guild_id}/bans/${user_id}`, {
        body: { delete_message_seconds },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_unban_member',
    toolset: 'moderation',
    command: ['ban', 'remove'],
    title: 'Unban a user',
    description: 'Lift the ban of a user.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /guilds/{guild_id}/bans/{user_id}'],
    input: { guild_id: snowflake('Guild'), user_id: snowflake('User'), reason: auditLogReason },
    run: (rest, { guild_id, user_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/bans/${user_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_list_bans',
    toolset: 'moderation',
    command: ['ban', 'list'],
    title: 'List bans',
    description: 'List the bans of a guild in user ID order, up to 1000 per call.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/bans'],
    input: {
      guild_id: snowflake('Guild'),
      limit: z.int().min(1).max(1000).optional().describe('Number of bans (default 1000)'),
      after: snowflake('User').optional().describe('Return bans after this user ID'),
      before: snowflake('User').optional().describe('Return bans before this user ID'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/bans`, { query }),
  }),
  defineTool({
    name: 'discord_bulk_delete_messages',
    toolset: 'moderation',
    command: ['message', 'bulk-delete'],
    title: 'Delete messages in bulk',
    description:
      'Delete 2 to 100 messages of one channel at once. Messages older than 14 days cannot be bulk deleted. Needs the Manage Messages permission.',
    profileTypes: ['bot'],
    access: 'destructive',
    routes: ['POST /channels/{channel_id}/messages/bulk-delete'],
    input: {
      channel_id: snowflake('Channel'),
      message_ids: z
        .array(snowflake('Message'))
        .min(2)
        .max(100)
        .describe('2 to 100 messages of the channel, none older than 14 days'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, message_ids, reason }) =>
      rest.request('POST', `/channels/${channel_id}/messages/bulk-delete`, {
        body: { messages: message_ids },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_ban',
    toolset: 'moderation',
    command: ['ban', 'get'],
    title: 'Get a ban',
    description: 'Get the ban of one user, with its reason, failing when the user is not banned.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/bans/{user_id}'],
    input: { guild_id: snowflake('Guild'), user_id: snowflake('User') },
    run: (rest, { guild_id, user_id }) =>
      rest.request('GET', `/guilds/${guild_id}/bans/${user_id}`),
  }),
  defineTool({
    name: 'discord_bulk_ban_members',
    toolset: 'moderation',
    command: ['ban', 'bulk'],
    title: 'Ban several users',
    description:
      'Ban up to 200 users at once, optionally deleting their recent messages. Returns the users banned and those that could not be. Needs Ban Members and Manage Guild.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['POST /guilds/{guild_id}/bulk-ban'],
    input: {
      guild_id: snowflake('Guild'),
      user_ids: z.array(snowflake('User')).min(1).max(200).describe('1 to 200 users to ban'),
      delete_message_seconds: z
        .int()
        .min(0)
        .max(MAX_BAN_MESSAGE_DELETE_SECONDS)
        .optional()
        .describe('Delete their messages from this many seconds back, up to 7 days'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/bulk-ban`, { body, reason }),
  }),
]
