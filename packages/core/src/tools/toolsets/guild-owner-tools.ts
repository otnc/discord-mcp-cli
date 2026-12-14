import { z } from 'zod'
import { type ApiRoute, defineTool } from '../define-tool'
import { auditLogReason, imageDataUri, snowflake, USER_ONLY } from '../fields'

const guild = { guild_id: snowflake('Guild') }

/** The insights reports Userdoccers documents, without the two it marks deprecated. */
export const INSIGHT_REPORTS = [
  'growth-activation/overview',
  'growth-activation/joins',
  'growth-activation/joins-by-invite-link',
  'growth-activation/joins-by-referrer',
  'growth-activation/joins-by-source',
  'growth-activation/leavers',
  'growth-activation/activation',
  'growth-activation/retention',
  'growth-activation/membership',
  'engagement/base',
  'engagement/overview',
  'engagement/muters',
  'engagement/pruneable-members',
  'engagement/text-channels',
  'engagement/voice-channels',
  'audience/new-members-by-discord-tenure',
  'audience/participators-by-guild-tenure',
  'audience/participators-by-platform',
  'audience/participators-by-reg-country',
  'channel-following/overview',
  'channel-following/announcements-by-channel',
  'channel-following/reach',
  'channel-following/following-guild-size-by-channel',
  'welcome-screen/funnel',
] as const

const INSIGHT_INTERVALS = ['hourly', 'daily', 'weekly', 'monthly'] as const

const insightInterval = (interval: (typeof INSIGHT_INTERVALS)[number]) => {
  switch (interval) {
    case 'hourly':
      return 0
    case 'daily':
      return 1
    case 'weekly':
      return 2
    case 'monthly':
      return 3
  }
}

export const guildOwnerTools = [
  defineTool({
    name: 'discord_create_guild',
    toolset: 'user-guild-owner',
    command: ['guild', 'create'],
    title: 'Create a guild',
    description:
      'Create a guild owned by the account, empty or from a guild template with its channels, roles and settings.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /guilds', 'POST /guilds/templates/{code}'],
    input: {
      name: z.string().trim().min(2).max(100).describe('Guild name'),
      icon: imageDataUri.optional().describe('Guild icon'),
      template_code: z
        .string()
        .min(1)
        .optional()
        .describe('Template code, from its discord.new link, to copy the guild from'),
    },
    run: (rest, { template_code, ...body }) =>
      template_code === undefined
        ? rest.request('POST', '/guilds', { body })
        : rest.request('POST', `/guilds/templates/${encodeURIComponent(template_code)}`, { body }),
  }),
  defineTool({
    name: 'discord_delete_guild',
    toolset: 'user-guild-owner',
    command: ['guild', 'delete'],
    title: 'Delete a guild',
    description:
      'Delete a guild the account owns, with all its channels and messages, for good. Discord may ask for multi-factor authentication.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}'],
    input: guild,
    confirmation: ({ guild_id }) =>
      `Delete guild ${guild_id} with all its channels and messages? This cannot be undone.`,
    run: (rest, { guild_id }) => rest.request('DELETE', `/guilds/${guild_id}`),
  }),
  defineTool({
    name: 'discord_send_guild_transfer_code',
    toolset: 'user-guild-owner',
    command: ['guild', 'send-transfer-code'],
    title: 'Email a guild transfer code',
    description:
      'Have Discord email the owner a code for discord_transfer_guild. Only needed when the owner has an email address and no multi-factor authentication.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/pincode'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('PUT', `/guilds/${guild_id}/pincode`),
  }),
  defineTool({
    name: 'discord_transfer_guild',
    toolset: 'user-guild-owner',
    command: ['guild', 'transfer'],
    title: 'Transfer a guild',
    description:
      'Make another member the owner of a guild the account owns. An owner with an email address and no multi-factor authentication needs the code from discord_send_guild_transfer_code; otherwise Discord may ask for multi-factor authentication.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['PATCH /guilds/{guild_id}'],
    input: {
      ...guild,
      owner_id: snowflake('New owner'),
      code: z.string().min(1).optional().describe('The code Discord emailed to the owner'),
      reason: auditLogReason,
    },
    confirmation: ({ guild_id, owner_id }) =>
      `Make user ${owner_id} the owner of guild ${guild_id}? Only the new owner can give it back.`,
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}`, { body, reason }),
  }),
  defineTool({
    name: 'discord_set_vanity_url',
    toolset: 'user-guild-owner',
    command: ['guild', 'set-vanity-url'],
    title: 'Set the vanity invite',
    description:
      'Set or clear the custom invite code (discord.gg/code) of a guild with the VANITY_URL feature; a guild without it can only clear it. Needs Manage Guild and Create Invite. Discord may ask for multi-factor authentication.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/vanity-url'],
    input: {
      ...guild,
      code: z
        .string()
        .regex(/^[A-Za-z0-9-]{2,25}$/)
        .nullable()
        .describe('2 to 25 letters, digits and hyphens, or null to clear it'),
    },
    run: (rest, { guild_id, code }) =>
      rest.request('PATCH', `/guilds/${guild_id}/vanity-url`, { body: { code } }),
  }),
  defineTool({
    name: 'discord_set_guild_mfa_level',
    toolset: 'user-guild-owner',
    command: ['guild', 'set-mfa-level'],
    title: 'Set the guild 2FA requirement',
    description:
      'Choose whether moderators of a guild the account owns need multi-factor authentication for moderation actions. Discord may ask for multi-factor authentication.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/mfa'],
    input: {
      ...guild,
      required: z.boolean().describe('Whether moderation actions need multi-factor authentication'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, required, reason }) =>
      rest.request('POST', `/guilds/${guild_id}/mfa`, {
        body: { level: required ? 1 : 0 },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_guild_insights',
    toolset: 'user-guild-owner',
    command: ['guild', 'insights'],
    title: 'Get guild insights',
    description:
      'Get a Server Insights report of a guild that has insights, as rows per interval. Most guilds only keep the last 120 days; audience and welcome screen reports cover members who visited in the last 28 days. An interval a report does not support returns no rows.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: INSIGHT_REPORTS.map((report): ApiRoute => `GET /guilds/{guild_id}/analytics/${report}`),
    input: {
      ...guild,
      report: z.enum(INSIGHT_REPORTS).describe('Which report, as area/name'),
      start: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 start of the data'),
      end: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 end of the data'),
      interval: z.enum(INSIGHT_INTERVALS).optional().describe('How rows are grouped'),
      channel_id: snowflake('Announcement channel')
        .optional()
        .describe(
          'Only for channel-following/following-guild-size-by-channel: the followed channel; leave out for all of them',
        ),
    },
    run: (rest, { guild_id, report, interval, channel_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/analytics/${report}`, {
        query: {
          ...query,
          interval: interval === undefined ? undefined : insightInterval(interval),
          // Discord reads 0 as every followed channel.
          channel_id:
            report === 'channel-following/following-guild-size-by-channel'
              ? (channel_id ?? '0')
              : undefined,
        },
      }),
  }),
]
