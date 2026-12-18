import { z } from 'zod'
import { defineTool } from '../define-tool'
import {
  auditLogReason,
  BOT_OR_USER,
  bypassesVerification,
  imageDataUri,
  memberFlags,
  snowflake,
} from '../fields'

const guild = { guild_id: snowflake('Guild') }
const nullableChannel = (what: string) =>
  snowflake(what).nullable().optional().describe(`${what} ID (snowflake), or null for none`)
const templateCode = z.string().min(1).describe('Template code, from its discord.new link')

const VERIFICATION_LEVELS = { none: 0, low: 1, medium: 2, high: 3, very_high: 4 } as const
const CONTENT_FILTERS = { disabled: 0, members_without_roles: 1, all_members: 2 } as const
const NOTIFICATIONS = { all_messages: 0, only_mentions: 1 } as const
const CONTENT_LEVELS = { not_rated: 0, explicit: 1, safe: 2, age_restricted: 3 } as const
const PROMPT_TYPES = { multiple_choice: 0, dropdown: 1 } as const
const onboardingPrompts = z
  .array(
    z.looseObject({
      id: snowflake('Prompt').describe(
        'The ID of a prompt to keep, or a new snowflake for a new one',
      ),
      title: z.string().min(1).max(100),
      options: z
        .array(
          z.looseObject({
            id: snowflake('Option').optional().describe('The ID of an option to keep'),
            title: z.string().min(1).max(50),
            description: z.string().max(100).nullable().optional(),
            emoji_id: snowflake('Emoji').optional().describe('A custom emoji'),
            emoji_name: z
              .string()
              .max(100)
              .optional()
              .describe('A Unicode emoji, or the name of the custom one'),
            emoji_animated: z.boolean().optional(),
            role_ids: z
              .array(snowflake('Role'))
              .max(50)
              .optional()
              .describe('Roles a member who picks it gets'),
            channel_ids: z
              .array(snowflake('Channel'))
              .max(50)
              .optional()
              .describe('Channels a member who picks it sees'),
          }),
        )
        .min(1)
        .max(50),
      type: z.enum(['multiple_choice', 'dropdown']).optional(),
      single_select: z.boolean().optional(),
      required: z.boolean().optional(),
      in_onboarding: z
        .boolean()
        .optional()
        .describe('Ask it when a member joins, not only in Channels & Roles'),
    }),
  )
  .max(15)
  .optional()
  .describe('Every prompt the onboarding should have; a prompt left out is deleted')

export const guildAdminTools = [
  defineTool({
    name: 'discord_edit_guild',
    toolset: 'guild-admin',
    command: ['guild', 'edit'],
    title: 'Edit a guild',
    description:
      'Change guild settings. Fields left out stay as they are; images are data URIs, or null to remove them. Needs Manage Guild.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}'],
    input: {
      ...guild,
      name: z.string().min(2).max(100).optional(),
      description: z
        .string()
        .max(300)
        .nullable()
        .optional()
        .describe('Description shown in Server Discovery and invites, up to 300 characters'),
      icon: imageDataUri.nullable().optional().describe('Guild icon'),
      banner: imageDataUri.nullable().optional().describe('Banner, which needs the BANNER feature'),
      splash: imageDataUri
        .nullable()
        .optional()
        .describe('Background of the invite page, which needs the INVITE_SPLASH feature'),
      discovery_splash: imageDataUri
        .nullable()
        .optional()
        .describe('Background of the guild in Server Discovery'),
      home_header: imageDataUri.nullable().optional().describe('Header image of the guild home'),
      features: z
        .array(z.string().min(1))
        .optional()
        .describe(
          'Every feature the guild should have, replacing the current list; only some can be turned on or off, such as COMMUNITY, DISCOVERABLE, INVITES_DISABLED and RAID_ALERTS_DISABLED',
        ),
      verification_level: z
        .enum(['none', 'low', 'medium', 'high', 'very_high'])
        .optional()
        .describe(
          'What members need before they can talk: none; low, a verified email; medium, also an account older than 5 minutes; high, also membership longer than 10 minutes; very_high, a verified phone',
        ),
      explicit_content_filter: z
        .enum(['disabled', 'members_without_roles', 'all_members'])
        .optional()
        .describe(
          'Whose messages are scanned for explicit media: nobody, members without roles, or everyone',
        ),
      default_message_notifications: z
        .enum(['all_messages', 'only_mentions'])
        .optional()
        .describe('What notifies members who have not changed their notification settings'),
      preferred_locale: z.string().optional().describe('Locale such as en-US or ja'),
      afk_channel_id: nullableChannel('AFK voice channel'),
      afk_timeout: z
        .union([z.literal(60), z.literal(300), z.literal(900), z.literal(1800), z.literal(3600)])
        .optional()
        .describe('Seconds before an idle member is moved to the AFK channel'),
      system_channel_id: nullableChannel('System message channel'),
      system_channel_flags: z.int().min(0).optional().describe('System channel flags bit set'),
      rules_channel_id: nullableChannel('Rules channel'),
      public_updates_channel_id: nullableChannel('Community updates channel'),
      safety_alerts_channel_id: nullableChannel('Safety alerts channel'),
      premium_progress_bar_enabled: z
        .boolean()
        .optional()
        .describe('Show the boost progress bar under the guild name'),
      owner_configured_content_level: z
        .enum(['not_rated', 'explicit', 'safe', 'age_restricted'])
        .optional()
        .describe(
          "The owner's rating of the guild's content: explicit is for adults only, age_restricted has mildly mature content",
        ),
      reason: auditLogReason,
    },
    run: (
      rest,
      {
        guild_id,
        verification_level,
        explicit_content_filter,
        default_message_notifications,
        owner_configured_content_level,
        reason,
        ...body
      },
    ) =>
      rest.request('PATCH', `/guilds/${guild_id}`, {
        body: {
          ...body,
          verification_level:
            verification_level === undefined ? undefined : VERIFICATION_LEVELS[verification_level],
          explicit_content_filter:
            explicit_content_filter === undefined
              ? undefined
              : CONTENT_FILTERS[explicit_content_filter],
          default_message_notifications:
            default_message_notifications === undefined
              ? undefined
              : NOTIFICATIONS[default_message_notifications],
          owner_configured_content_level:
            owner_configured_content_level === undefined
              ? undefined
              : CONTENT_LEVELS[owner_configured_content_level],
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_guild_preview',
    toolset: 'guild-admin',
    command: ['guild', 'preview'],
    title: 'Preview a guild',
    description:
      'Get the public preview of a discoverable guild, or of a guild the account is in: name, description, emojis, stickers and member counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/preview'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/preview`),
  }),
  defineTool({
    name: 'discord_get_vanity_url',
    toolset: 'guild-admin',
    command: ['guild', 'vanity-url'],
    title: 'Get the vanity invite',
    description: "Get a guild's vanity invite code and how often it was used. Needs Manage Guild.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/vanity-url'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/vanity-url`),
  }),
  defineTool({
    name: 'discord_pause_guild_activity',
    toolset: 'guild-admin',
    command: ['guild', 'pause'],
    title: 'Pause invites or DMs',
    description:
      'Pause invites, or DMs between members who are not friends, until a time at most 24 hours ahead, such as during a raid. null resumes them. Needs Manage Guild.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/incident-actions'],
    input: {
      ...guild,
      invites_disabled_until: z.iso
        .datetime({ offset: true })
        .nullable()
        .describe('ISO 8601 time until which invites are paused, or null to resume them'),
      dms_disabled_until: z.iso
        .datetime({ offset: true })
        .nullable()
        .describe('ISO 8601 time until which DMs are paused, or null to resume them'),
    },
    run: (rest, { guild_id, ...body }) =>
      rest.request('PUT', `/guilds/${guild_id}/incident-actions`, { body }),
  }),
  defineTool({
    name: 'discord_list_integrations',
    toolset: 'guild-admin',
    command: ['integration', 'list'],
    title: 'List integrations',
    description: 'List the integrations of a guild, such as bots and Twitch or YouTube links.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/integrations'],
    input: {
      ...guild,
      has_commands: z
        .boolean()
        .optional()
        .describe('Only application integrations with registered commands'),
      include_role_connections_metadata: z
        .boolean()
        .optional()
        .describe('Include the role connection metadata of each integration'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/integrations`, { query }),
  }),
  defineTool({
    name: 'discord_delete_integration',
    toolset: 'guild-admin',
    command: ['integration', 'delete'],
    title: 'Delete an integration',
    description:
      'Remove an integration from a guild. Removing a bot integration also removes the bot and its webhooks.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/integrations/{integration_id}'],
    input: { ...guild, integration_id: snowflake('Integration'), reason: auditLogReason },
    run: (rest, { guild_id, integration_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/integrations/${integration_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_add_guild_member',
    toolset: 'guild-admin',
    command: ['member', 'add'],
    title: 'Add a member with OAuth2',
    description:
      'Add a user to a guild with an OAuth2 access token that has the guilds.join scope, granted to the bot application. Returns nothing when the user is already a member.',
    profileTypes: ['bot'],
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/members/{user_id}'],
    input: {
      ...guild,
      user_id: snowflake('User'),
      access_token: z.string().min(1).describe("The user's OAuth2 access token"),
      nick: z.string().max(32).optional(),
      roles: z.array(snowflake('Role')).max(250).optional().describe('Role IDs to give the member'),
      mute: z.boolean().optional().describe('Server mute the member in voice channels'),
      deaf: z.boolean().optional().describe('Server deafen the member in voice channels'),
      bypasses_verification: bypassesVerification,
    },
    run: (rest, { guild_id, user_id, bypasses_verification, ...body }) =>
      rest.request('PUT', `/guilds/${guild_id}/members/${user_id}`, {
        body: { ...body, flags: memberFlags(bypasses_verification) },
      }),
  }),
  defineTool({
    name: 'discord_get_new_member_welcome',
    toolset: 'guild-admin',
    command: ['guild', 'new-member-welcome'],
    title: 'Get the new member welcome',
    description: 'Get the welcome message and actions a guild shows new members.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/new-member-welcome'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/new-member-welcome`),
  }),
  defineTool({
    name: 'discord_get_onboarding',
    toolset: 'guild-admin',
    command: ['onboarding', 'get'],
    title: 'Get onboarding',
    description: "Get a guild's onboarding: its prompts, default channels and mode.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/onboarding'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/onboarding`),
  }),
  defineTool({
    name: 'discord_edit_onboarding',
    toolset: 'guild-admin',
    command: ['onboarding', 'edit'],
    title: 'Edit onboarding',
    description:
      "Replace a guild's onboarding. A prompt left out of prompts is deleted. Needs Manage Guild and Manage Roles.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/onboarding'],
    input: {
      ...guild,
      prompts: onboardingPrompts,
      default_channel_ids: z
        .array(snowflake('Channel'))
        .max(500)
        .optional()
        .describe('Channels every member sees'),
      enabled: z.boolean().optional().describe('Show onboarding to new members'),
      mode: z
        .enum(['default', 'advanced'])
        .optional()
        .describe('advanced counts the prompts toward the onboarding requirements'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, mode, prompts, reason, ...body }) =>
      rest.request('PUT', `/guilds/${guild_id}/onboarding`, {
        body: {
          ...body,
          prompts: prompts?.map(({ type, ...prompt }) => ({
            ...prompt,
            type: type === undefined ? undefined : PROMPT_TYPES[type],
          })),
          mode: mode === undefined ? undefined : mode === 'advanced' ? 1 : 0,
        },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_welcome_screen',
    toolset: 'guild-admin',
    command: ['welcome-screen', 'get'],
    title: 'Get the welcome screen',
    description: "Get a Community guild's welcome screen.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/welcome-screen'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/welcome-screen`),
  }),
  defineTool({
    name: 'discord_edit_welcome_screen',
    toolset: 'guild-admin',
    command: ['welcome-screen', 'edit'],
    title: 'Edit the welcome screen',
    description:
      "Change a Community guild's welcome screen. Each welcome channel has channel_id, description and an optional emoji_id or emoji_name. Needs Manage Guild.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/welcome-screen'],
    input: {
      ...guild,
      enabled: z.boolean().optional().describe('Show the welcome screen to new members'),
      description: z
        .string()
        .max(140)
        .nullable()
        .optional()
        .describe('Text at the top of the welcome screen, up to 140 characters'),
      welcome_channels: z
        .array(
          z.strictObject({
            channel_id: snowflake('Channel'),
            description: z.string().max(42),
            emoji_id: snowflake('Emoji').nullable().optional(),
            emoji_name: z.string().nullable().optional(),
          }),
        )
        .max(5)
        .optional()
        .describe('Up to 5 channels to suggest, each with a description of up to 42 characters'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/welcome-screen`, { body, reason }),
  }),
  defineTool({
    name: 'discord_get_widget_settings',
    toolset: 'guild-admin',
    command: ['widget', 'settings'],
    title: 'Get widget settings',
    description: "Get whether a guild's widget is on and which channel its invite leads to.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/widget'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/widget`),
  }),
  defineTool({
    name: 'discord_edit_widget_settings',
    toolset: 'guild-admin',
    command: ['widget', 'edit'],
    title: 'Edit widget settings',
    description:
      "Turn a guild's widget on or off, or change its invite channel. Needs Manage Guild.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/widget'],
    input: {
      ...guild,
      enabled: z.boolean().optional().describe('Turn the widget on or off'),
      channel_id: nullableChannel('Invite channel'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/widget`, { body, reason }),
  }),
  defineTool({
    name: 'discord_get_widget',
    toolset: 'guild-admin',
    command: ['widget', 'get'],
    title: 'Get the widget',
    description:
      "Get a guild's public widget: its invite, voice channels and online members as JSON, or as a PNG data URI when image_style is given. The widget must be on.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/widget.json', 'GET /guilds/{guild_id}/widget.png'],
    input: {
      ...guild,
      image_style: z
        .enum(['shield', 'banner1', 'banner2', 'banner3', 'banner4'])
        .optional()
        .describe('Return the widget as an image in this style'),
    },
    run: (rest, { guild_id, image_style }) =>
      image_style === undefined
        ? rest.request('GET', `/guilds/${guild_id}/widget.json`)
        : rest.request('GET', `/guilds/${guild_id}/widget.png`, { query: { style: image_style } }),
  }),
  defineTool({
    name: 'discord_preview_prune',
    toolset: 'guild-admin',
    command: ['prune', 'preview'],
    title: 'Count members a prune would remove',
    description:
      'Count the members without roles who have not been seen for the given days and a prune would kick. include_roles also counts members with those roles. Needs Manage Guild and Kick Members.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/prune'],
    input: {
      ...guild,
      days: z.int().min(1).max(30).optional().describe('Days of inactivity; 7 by default'),
      include_roles: z
        .array(snowflake('Role'))
        .optional()
        .describe('Also count inactive members who have only these roles'),
    },
    run: (rest, { guild_id, days, include_roles }) =>
      rest.request('GET', `/guilds/${guild_id}/prune`, {
        query: { days, include_roles: include_roles?.join(',') },
      }),
  }),
  defineTool({
    name: 'discord_prune_members',
    toolset: 'guild-admin',
    command: ['prune', 'run'],
    title: 'Prune inactive members',
    description:
      'Kick the members without roles who have not been seen for the given days. include_roles also prunes members with those roles. Needs Manage Guild and Kick Members.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['POST /guilds/{guild_id}/prune'],
    input: {
      ...guild,
      days: z.int().min(1).max(30).describe('Days of inactivity'),
      include_roles: z
        .array(snowflake('Role'))
        .optional()
        .describe('Also prune inactive members who have only these roles'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/prune`, {
        body: { ...body, compute_prune_count: true },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_template',
    toolset: 'guild-admin',
    command: ['template', 'get'],
    title: 'Get a guild template',
    description: 'Get a guild template by its code, with the guild it would create.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/templates/{code}'],
    input: { code: templateCode },
    run: (rest, { code }) => rest.request('GET', `/guilds/templates/${encodeURIComponent(code)}`),
  }),
  defineTool({
    name: 'discord_list_templates',
    toolset: 'guild-admin',
    command: ['template', 'list'],
    title: 'List guild templates',
    description: 'List the templates made from a guild. Needs Manage Guild.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/templates'],
    input: guild,
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/templates`),
  }),
  defineTool({
    name: 'discord_create_template',
    toolset: 'guild-admin',
    command: ['template', 'create'],
    title: 'Create a guild template',
    description:
      "Make a template from a guild's channels, roles and settings. A guild has at most one. Needs Manage Guild.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/templates'],
    input: {
      ...guild,
      name: z.string().min(1).max(100),
      description: z.string().max(120).nullable().optional().describe('Up to 120 characters'),
    },
    run: (rest, { guild_id, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/templates`, { body }),
  }),
  defineTool({
    name: 'discord_sync_template',
    toolset: 'guild-admin',
    command: ['template', 'sync'],
    title: 'Sync a guild template',
    description: "Update a template to the guild's current channels, roles and settings.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/templates/{code}'],
    input: { ...guild, code: templateCode },
    run: (rest, { guild_id, code }) =>
      rest.request('PUT', `/guilds/${guild_id}/templates/${encodeURIComponent(code)}`),
  }),
  defineTool({
    name: 'discord_edit_template',
    toolset: 'guild-admin',
    command: ['template', 'edit'],
    title: 'Edit a guild template',
    description: "Change a template's name or description.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/templates/{code}'],
    input: {
      ...guild,
      code: templateCode,
      name: z.string().min(1).max(100).optional(),
      description: z
        .string()
        .max(120)
        .nullable()
        .optional()
        .describe('Up to 120 characters; null clears it'),
    },
    run: (rest, { guild_id, code, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/templates/${encodeURIComponent(code)}`, {
        body,
      }),
  }),
  defineTool({
    name: 'discord_delete_template',
    toolset: 'guild-admin',
    command: ['template', 'delete'],
    title: 'Delete a guild template',
    description: 'Delete a guild template, so its link stops working.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/templates/{code}'],
    input: { ...guild, code: templateCode },
    run: (rest, { guild_id, code }) =>
      rest.request('DELETE', `/guilds/${guild_id}/templates/${encodeURIComponent(code)}`),
  }),
]
