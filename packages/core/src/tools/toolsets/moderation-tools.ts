import { z } from 'zod'
import { DiscordRestError } from '../../rest/errors'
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

const MEMBER_SORTS = ['joined_newest', 'joined_oldest', 'account_newest', 'account_oldest'] as const
type MemberSort = (typeof MEMBER_SORTS)[number]

const memberSortType = (sort: MemberSort) => {
  switch (sort) {
    case 'joined_newest':
      return 1
    case 'joined_oldest':
      return 2
    case 'account_newest':
      return 3
    case 'account_oldest':
      return 4
  }
}

const memberCursor = (what: string) =>
  z
    .strictObject({
      user_id: snowflake('Member'),
      guild_joined_at: z.int().describe("The member's joined_at as Unix time in milliseconds"),
    })
    .optional()
    .describe(`Return members ${what} this one, taken from a member of the previous page`)

const queryValues = <T extends z.ZodType>(value: T) => z.array(value).min(1).max(10)

const IndexNotReadySchema = z.looseObject({
  code: z.literal(110000),
  retry_after: z.number().nonnegative(),
})

const unixMillis = (iso: string | undefined) =>
  iso === undefined ? undefined : new Date(iso).getTime()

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
        .max(350)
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
  defineTool({
    name: 'discord_filter_members',
    toolset: 'moderation',
    command: ['member', 'filter'],
    title: 'Filter members',
    description:
      'Find guild members by name, role, join time, how they joined and safety flags; a member must match every filter given. Returns the members with how they joined, and the total count. Needs Manage Guild, and for a bot the Server Members intent. Members who joined in the last moments may be missing until Discord indexes them.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['POST /guilds/{guild_id}/members-search'],
    input: {
      guild_id: snowflake('Guild'),
      usernames: queryValues(z.string().min(1).max(100))
        .optional()
        .describe(
          'Match members whose username, display name or nickname starts with any of these',
        ),
      user_ids: queryValues(snowflake('User')).optional().describe('Match any of these members'),
      role_ids: queryValues(snowflake('Role'))
        .optional()
        .describe('Match members who have every one of these roles'),
      any_role_ids: queryValues(snowflake('Role'))
        .optional()
        .describe('Match members who have at least one of these roles'),
      joined_after: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('Match members who joined the guild at or after this time'),
      joined_before: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('Match members who joined the guild at or before this time'),
      join_source_types: queryValues(z.int().min(0))
        .optional()
        .describe(
          'Match members who joined in any of these ways, as Discord join source type numbers',
        ),
      invite_codes: queryValues(z.string().min(1).max(100))
        .optional()
        .describe('Match members who joined with any of these invite codes or the vanity code'),
      pending: z
        .boolean()
        .optional()
        .describe(
          'true: only members who have not passed membership screening; false: only those who have',
        ),
      rejoined: z
        .boolean()
        .optional()
        .describe('true: only members who left and joined again; false: only those who did not'),
      flagged_for_spam: z
        .boolean()
        .optional()
        .describe(
          'true: only members Discord flags as likely spammers; false: only those it does not',
        ),
      username_quarantined: z
        .boolean()
        .optional()
        .describe(
          'true: only members an AutoMod rule quarantined for their name; false: only those it did not',
        ),
      only_timed_out: z.boolean().optional().describe('Only members in a timeout now'),
      only_unusual_dm_activity: z
        .boolean()
        .optional()
        .describe('Only members flagged for unusual DM activity now'),
      sort: z
        .enum(MEMBER_SORTS)
        .optional()
        .describe(
          'Order by when they joined the guild or when their account was made; joined_newest by default',
        ),
      limit: z.int().min(1).max(1000).optional().describe('Most members to return (default 25)'),
      after: memberCursor('after'),
      before: memberCursor('before'),
    },
    run: async (rest, { guild_id, sort, limit, after, before, ...filters }) => {
      const now = { gte: Date.now() }
      const safetySignals = {
        unusual_account_activity: filters.flagged_for_spam,
        automod_quarantined_username: filters.username_quarantined,
        communication_disabled_until: filters.only_timed_out ? { range: now } : undefined,
        unusual_dm_activity_until: filters.only_unusual_dm_activity ? { range: now } : undefined,
      }
      const response = await rest.request('POST', `/guilds/${guild_id}/members-search`, {
        body: {
          limit,
          sort: sort === undefined ? undefined : memberSortType(sort),
          after,
          before,
          and_query: {
            usernames: filters.usernames && { or_query: filters.usernames },
            user_id: filters.user_ids && { or_query: filters.user_ids },
            role_ids:
              filters.role_ids || filters.any_role_ids
                ? { and_query: filters.role_ids, or_query: filters.any_role_ids }
                : undefined,
            guild_joined_at:
              filters.joined_after || filters.joined_before
                ? {
                    range: {
                      gte: unixMillis(filters.joined_after),
                      lte: unixMillis(filters.joined_before),
                    },
                  }
                : undefined,
            join_source_type: filters.join_source_types && { or_query: filters.join_source_types },
            source_invite_code: filters.invite_codes && { or_query: filters.invite_codes },
            is_pending: filters.pending,
            did_rejoin: filters.rejoined,
            safety_signals: Object.values(safetySignals).some((value) => value !== undefined)
              ? safetySignals
              : undefined,
          },
        },
      })
      const notReady = IndexNotReadySchema.safeParse(response)
      if (notReady.success) {
        const seconds = Math.max(1, Math.ceil(notReady.data.retry_after))
        throw new DiscordRestError(
          `Discord is still indexing the members of this guild for search. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`,
        )
      }
      return response
    },
  }),
]
