import { z } from 'zod'
import { dataUriToFile } from '../../data-uri/data-uri-to-file'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, imageDataUri, snowflake } from '../fields'

const BOT_ONLY = ['bot'] as const
const COMMAND_TYPES = { slash: 1, user: 2, message: 3, primary_entry_point: 4 } as const
const COMMAND_HANDLERS = { app: 1, discord_launch_activity: 2 } as const
const emojiName = z
  .string()
  .regex(/^\w{2,32}$/)
  .describe('2 to 32 letters, digits or underscores')
const application = { application_id: snowflake('Application') }
const commandScope = {
  ...application,
  guild_id: snowflake('Guild')
    .optional()
    .describe('Guild ID (snowflake) for a guild command; leave out for a global command'),
}
const commandsPath = (applicationId: string, guildId: string | undefined) =>
  guildId === undefined
    ? `/applications/${applicationId}/commands`
    : `/applications/${applicationId}/guilds/${guildId}/commands`

const localizations = z
  .record(z.string(), z.string().max(100))
  .describe('Text by locale, such as {"ja":"..."}')

const optionFields = {
  type: z
    .int()
    .min(1)
    .max(11)
    .describe(
      '1 subcommand, 2 subcommand group, 3 string, 4 integer, 5 boolean, 6 user, 7 channel, 8 role, 9 mentionable, 10 number, 11 attachment',
    ),
  name: z.string().min(1).max(32),
  description: z.string().min(1).max(100),
  required: z.boolean().optional(),
  choices: z
    .array(
      z.looseObject({
        name: z.string().min(1).max(100),
        value: z.union([z.string().max(100), z.number()]),
        name_localizations: localizations.optional(),
      }),
    )
    .max(25)
    .optional(),
  channel_types: z
    .array(z.int().min(0))
    .optional()
    .describe('Channel types a channel option allows'),
  min_value: z.number().optional(),
  max_value: z.number().optional(),
  min_length: z.int().min(0).max(6000).optional(),
  max_length: z.int().min(1).max(6000).optional(),
  autocomplete: z.boolean().optional(),
  name_localizations: localizations.optional(),
  description_localizations: localizations.optional(),
}

// Discord nests options three levels deep at most: group, subcommand, option. Building each
// level, rather than one recursive schema, keeps $ref out of the JSON Schema clients read.
const leafOptions = z.array(z.looseObject(optionFields)).max(25)
const subcommandOptions = z
  .array(z.looseObject({ ...optionFields, options: leafOptions.optional() }))
  .max(25)
const commandOptions = z
  .array(z.looseObject({ ...optionFields, options: subcommandOptions.optional() }))
  .max(25)
  .describe(
    'Up to 25 options, or subcommands and groups of them; a group holds subcommands and a subcommand holds options',
  )

const commandFields = {
  description: z
    .string()
    .max(100)
    .optional()
    .describe('Description, 1 to 100 characters; required for slash commands'),
  options: commandOptions.optional(),
  default_member_permissions: z
    .string()
    .regex(/^\d+$/)
    .nullable()
    .optional()
    .describe('Permission bit set a member needs, as a decimal string; "0" hides it from all'),
  contexts: z
    .array(z.int().min(0).max(2))
    .optional()
    .describe('Where it can be used: 0 guilds, 1 the bot DM, 2 other DMs and group DMs'),
  integration_types: z
    .array(z.int().min(0).max(1))
    .optional()
    .describe('Installs it is offered for: 0 guild installs, 1 user installs'),
  nsfw: z.boolean().optional().describe('Age-restrict the command'),
  name_localizations: localizations
    .nullable()
    .optional()
    .describe('Name by locale, such as {"ja":"..."}; null clears them'),
  description_localizations: localizations
    .nullable()
    .optional()
    .describe('Description by locale, such as {"ja":"..."}; null clears them'),
  handler: z
    .enum(['app', 'discord_launch_activity'])
    .optional()
    .describe(
      'Who answers a primary_entry_point command: app gets the interaction, discord_launch_activity has Discord launch the Activity',
    ),
}
const commandName = z.string().min(1).max(32).describe('Command name; lowercase for slash commands')

const installConfig = z
  .looseObject({
    oauth2_install_params: z
      .looseObject({
        scopes: z.array(z.enum(['applications.commands', 'bot'])).min(1),
        permissions: z
          .string()
          .regex(/^\d+$/)
          .describe('Permission bit set; only with the bot scope'),
      })
      .nullable()
      .optional()
      .describe('Scopes and permissions of the in-app install link, or null for none'),
  })
  .optional()

export const applicationTools = [
  defineTool({
    name: 'discord_get_application',
    toolset: 'applications',
    command: ['app', 'get'],
    title: 'Get an application',
    description:
      "Get the bot's own application, or another one of the bot's owner when application_id is given, with its flags, install settings and counts.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /applications/@me', 'GET /applications/{application_id}'],
    input: { application_id: snowflake('Application').optional() },
    run: (rest, { application_id }) =>
      rest.request('GET', `/applications/${application_id ?? '@me'}`),
  }),
  defineTool({
    name: 'discord_edit_application',
    toolset: 'applications',
    command: ['app', 'edit'],
    title: 'Edit an application',
    description:
      "Change the bot's own application, or the one named by application_id. Fields left out stay as they are; images are data URIs, or null to remove them.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /applications/@me', 'PATCH /applications/{application_id}'],
    input: {
      application_id: snowflake('Application').optional(),
      description: z
        .string()
        .max(400)
        .optional()
        .describe('Description on the app profile, up to 400 characters'),
      icon: imageDataUri.nullable().optional().describe('Application icon'),
      cover_image: imageDataUri
        .nullable()
        .optional()
        .describe('Default cover image of rich presence invites'),
      tags: z
        .array(z.string().max(20))
        .max(5)
        .optional()
        .describe('Up to 5 tags of up to 20 characters that describe the application'),
      interactions_endpoint_url: z
        .url()
        .max(2048)
        .nullable()
        .optional()
        .describe('URL that receives interactions over HTTP instead of the Gateway'),
      role_connections_verification_url: z
        .url()
        .max(2048)
        .nullable()
        .optional()
        .describe('URL where users connect their account for linked roles'),
      custom_install_url: z
        .url()
        .max(2048)
        .nullable()
        .optional()
        .describe("Link the Add App button opens instead of Discord's own install link"),
      install_params: z
        .strictObject({ scopes: z.array(z.string()), permissions: z.string().regex(/^\d+$/) })
        .nullable()
        .optional()
        .describe('Scopes and permission bit set of the in-app install link'),
      integration_types_config: z
        .looseObject({
          0: installConfig.describe('Guild install'),
          1: installConfig.describe('User install'),
        })
        .optional()
        .describe('Install settings per integration type, keyed "0" for guild and "1" for user'),
      flags: z.int().min(0).optional().describe('Application flags that may be changed'),
      event_webhooks_url: z
        .url()
        .max(2048)
        .nullable()
        .optional()
        .describe('URL that receives webhook events, such as an authorization'),
      event_webhooks_status: z
        .enum(['disabled', 'enabled'])
        .optional()
        .describe('Turn webhook events on or off'),
      event_webhooks_types: z.array(z.string()).optional().describe('Event types to receive'),
      team_id: snowflake('Team')
        .nullable()
        .optional()
        .describe('The team that owns the application'),
      explicit_content_filter: z
        .enum(['inherit', 'always'])
        .optional()
        .describe(
          "Whether Discord scans media sent in interactions: inherit follows each guild's filter, always scans everywhere",
        ),
      max_participants: z
        .int()
        .min(-1)
        .nullable()
        .optional()
        .describe('Most participants in one Activity session; -1 for no limit'),
    },
    run: (rest, { application_id, event_webhooks_status, explicit_content_filter, ...body }) =>
      rest.request('PATCH', `/applications/${application_id ?? '@me'}`, {
        body: {
          ...body,
          explicit_content_filter:
            explicit_content_filter === undefined
              ? undefined
              : explicit_content_filter === 'always'
                ? 1
                : 0,
          event_webhooks_status:
            event_webhooks_status === undefined
              ? undefined
              : event_webhooks_status === 'enabled'
                ? 2
                : 1,
        },
      }),
  }),
  defineTool({
    name: 'discord_edit_bot_user',
    toolset: 'applications',
    command: ['bot', 'edit'],
    title: "Edit the bot's user",
    description:
      "Change the bot's username, avatar or banner. Fields left out stay as they are; null removes an image. Discord limits how often a bot can change its username.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me'],
    input: {
      username: z.string().min(2).max(32).optional().describe('2 to 32 characters'),
      avatar: imageDataUri.nullable().optional().describe('Avatar of the bot'),
      banner: imageDataUri.nullable().optional().describe('Profile banner of the bot'),
    },
    run: (rest, body) => {
      if (Object.keys(body).length === 0) {
        throw new Error('Give at least one field to change.')
      }
      return rest.request('PATCH', '/users/@me', { body })
    },
  }),
  defineTool({
    name: 'discord_get_activity_instance',
    toolset: 'applications',
    command: ['app', 'activity-instance'],
    title: 'Get an Activity instance',
    description: 'Get a running instance of an Activity: where it runs and who is in it.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /applications/{application_id}/activity-instances/{instance_id}'],
    input: { ...application, instance_id: z.string().min(1).describe('Activity instance ID') },
    run: (rest, { application_id, instance_id }) =>
      rest.request(
        'GET',
        `/applications/${application_id}/activity-instances/${encodeURIComponent(instance_id)}`,
      ),
  }),
  defineTool({
    name: 'discord_list_application_assets',
    toolset: 'applications',
    command: ['app', 'assets'],
    title: 'List rich presence assets',
    description:
      'List the art assets of an application that its rich presence can show, with their keys. The account must own the application or be on its team.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /applications/{application_id}/assets'],
    input: application,
    run: (rest, { application_id }) =>
      rest.request('GET', `/applications/${application_id}/assets`),
  }),
  defineTool({
    name: 'discord_delete_application_asset',
    toolset: 'applications',
    command: ['app', 'delete-asset'],
    title: 'Delete a rich presence asset',
    description:
      'Delete an art asset of an application by its key, as discord_list_application_assets lists it. The account must own the application or be on its team.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /applications/{application_id}/{asset_key}'],
    input: { ...application, asset_key: z.string().min(1).describe('Key of the asset') },
    run: (rest, { application_id, asset_key }) =>
      rest.request('DELETE', `/applications/${application_id}/${encodeURIComponent(asset_key)}`),
  }),
  defineTool({
    name: 'discord_upload_application_attachment',
    toolset: 'applications',
    command: ['app', 'upload-attachment'],
    title: 'Upload an application attachment',
    description:
      'Upload an image for an Activity to use, such as in a shared moment. Returns the attachment with its URL.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /applications/{application_id}/attachment'],
    input: { ...application, file: imageDataUri },
    run: (rest, { application_id, file }) =>
      rest.request('POST', `/applications/${application_id}/attachment`, {
        form: { file: dataUriToFile(file, 'attachment') },
      }),
  }),
  defineTool({
    name: 'discord_list_commands',
    toolset: 'applications',
    command: ['app-command', 'list'],
    title: 'List application commands',
    description:
      "List an application's global commands, or its commands in one guild when guild_id is given.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /applications/{application_id}/commands',
      'GET /applications/{application_id}/guilds/{guild_id}/commands',
    ],
    input: {
      ...commandScope,
      with_localizations: z.boolean().optional().describe('Include every localization'),
    },
    run: (rest, { application_id, guild_id, with_localizations }) =>
      rest.request('GET', commandsPath(application_id, guild_id), {
        query: { with_localizations },
      }),
  }),
  defineTool({
    name: 'discord_get_command',
    toolset: 'applications',
    command: ['app-command', 'get'],
    title: 'Get an application command',
    description: 'Get one global command, or one guild command when guild_id is given.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /applications/{application_id}/commands/{command_id}',
      'GET /applications/{application_id}/guilds/{guild_id}/commands/{command_id}',
    ],
    input: { ...commandScope, command_id: snowflake('Command') },
    run: (rest, { application_id, guild_id, command_id }) =>
      rest.request('GET', `${commandsPath(application_id, guild_id)}/${command_id}`),
  }),
  defineTool({
    name: 'discord_create_command',
    toolset: 'applications',
    command: ['app-command', 'create'],
    title: 'Create an application command',
    description:
      'Create a slash, user or message command, globally or in one guild when guild_id is given. Creating one with the name of an existing command replaces it.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'POST /applications/{application_id}/commands',
      'POST /applications/{application_id}/guilds/{guild_id}/commands',
    ],
    input: {
      ...commandScope,
      name: commandName,
      type: z
        .enum(['slash', 'user', 'message', 'primary_entry_point'])
        .optional()
        .describe('slash by default'),
      ...commandFields,
    },
    run: (rest, { application_id, guild_id, type, handler, ...command }) => {
      if (handler !== undefined && type !== 'primary_entry_point') {
        throw new Error(
          'handler needs type primary_entry_point: only entry point commands have one.',
        )
      }
      return rest.request('POST', commandsPath(application_id, guild_id), {
        body: {
          ...command,
          type: COMMAND_TYPES[type ?? 'slash'],
          handler: handler && COMMAND_HANDLERS[handler],
        },
      })
    },
  }),
  defineTool({
    name: 'discord_edit_command',
    toolset: 'applications',
    command: ['app-command', 'edit'],
    title: 'Edit an application command',
    description:
      'Change a global command, or a guild command when guild_id is given. Fields left out stay as they are.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'PATCH /applications/{application_id}/commands/{command_id}',
      'PATCH /applications/{application_id}/guilds/{guild_id}/commands/{command_id}',
    ],
    input: {
      ...commandScope,
      command_id: snowflake('Command'),
      name: commandName.optional(),
      ...commandFields,
    },
    run: (rest, { application_id, guild_id, command_id, handler, ...body }) =>
      rest.request('PATCH', `${commandsPath(application_id, guild_id)}/${command_id}`, {
        body: { ...body, handler: handler && COMMAND_HANDLERS[handler] },
      }),
  }),
  defineTool({
    name: 'discord_delete_command',
    toolset: 'applications',
    command: ['app-command', 'delete'],
    title: 'Delete an application command',
    description: 'Delete a global command, or a guild command when guild_id is given.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: [
      'DELETE /applications/{application_id}/commands/{command_id}',
      'DELETE /applications/{application_id}/guilds/{guild_id}/commands/{command_id}',
    ],
    input: { ...commandScope, command_id: snowflake('Command') },
    run: (rest, { application_id, guild_id, command_id }) =>
      rest.request('DELETE', `${commandsPath(application_id, guild_id)}/${command_id}`),
  }),
  defineTool({
    name: 'discord_set_commands',
    toolset: 'applications',
    command: ['app-command', 'set-all'],
    title: 'Replace all application commands',
    description:
      'Replace every global command, or every command in one guild when guild_id is given, with the given command objects. Commands left out are deleted; an empty list deletes them all.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: [
      'PUT /applications/{application_id}/commands',
      'PUT /applications/{application_id}/guilds/{guild_id}/commands',
    ],
    input: {
      ...commandScope,
      commands: z
        .array(
          z.looseObject({
            name: commandName,
            type: z
              .int()
              .min(1)
              .max(4)
              .optional()
              .describe('1 slash, 2 user, 3 message, 4 primary entry point'),
            description: z.string().max(100).optional(),
            options: commandOptions.optional(),
            default_member_permissions: z.string().regex(/^\d+$/).nullable().optional(),
            contexts: z.array(z.int().min(0).max(2)).optional(),
            integration_types: z.array(z.int().min(0).max(1)).optional(),
            nsfw: z.boolean().optional(),
            name_localizations: localizations
              .nullable()
              .optional()
              .describe('Name by locale, such as {"ja":"..."}; null clears them'),
            description_localizations: localizations
              .nullable()
              .optional()
              .describe('Description by locale, such as {"ja":"..."}; null clears them'),
          }),
        )
        .max(200)
        .describe('Every command the application should have; commands left out are deleted'),
    },
    run: (rest, { application_id, guild_id, commands }) =>
      rest.request('PUT', commandsPath(application_id, guild_id), { body: commands }),
  }),
  defineTool({
    name: 'discord_get_command_permissions',
    toolset: 'applications',
    command: ['app-command', 'permissions'],
    title: 'Get command permissions',
    description:
      "Get who may use an application's commands in a guild: for every command, or one when command_id is given.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /applications/{application_id}/guilds/{guild_id}/commands/permissions',
      'GET /applications/{application_id}/guilds/{guild_id}/commands/{command_id}/permissions',
    ],
    input: {
      ...application,
      guild_id: snowflake('Guild'),
      command_id: snowflake('Command').optional(),
    },
    run: (rest, { application_id, guild_id, command_id }) =>
      rest.request(
        'GET',
        command_id === undefined
          ? `/applications/${application_id}/guilds/${guild_id}/commands/permissions`
          : `/applications/${application_id}/guilds/${guild_id}/commands/${command_id}/permissions`,
      ),
  }),
  defineTool({
    name: 'discord_set_command_permissions',
    toolset: 'applications',
    command: ['app-command', 'set-permissions'],
    title: 'Set command permissions',
    description:
      'Replace who may use a command in a guild. Each permission names a role, user or channel by id, its type (1 role, 2 user, 3 channel) and whether it is allowed. Discord accepts this only with an OAuth2 token of a guild admin that has the applications.commands.permissions.update scope.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'PUT /applications/{application_id}/guilds/{guild_id}/commands/{command_id}/permissions',
    ],
    input: {
      ...application,
      guild_id: snowflake('Guild'),
      command_id: snowflake('Command'),
      permissions: z
        .array(
          z.strictObject({
            id: snowflake('Role, user or channel'),
            type: z.int().min(1).max(3),
            permission: z.boolean(),
          }),
        )
        .max(100)
        .describe(
          'Up to 100 overrides, replacing the current ones: id, type (1 role, 2 user, 3 channel) and permission, true to allow or false to deny',
        ),
    },
    run: (rest, { application_id, guild_id, command_id, permissions }) =>
      rest.request(
        'PUT',
        `/applications/${application_id}/guilds/${guild_id}/commands/${command_id}/permissions`,
        { body: { permissions } },
      ),
  }),
  defineTool({
    name: 'discord_list_application_emojis',
    toolset: 'applications',
    command: ['app-emoji', 'list'],
    title: 'List application emojis',
    description:
      'List the emojis an application owns, which its bot can use anywhere, or get one when emoji_id is given.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /applications/{application_id}/emojis',
      'GET /applications/{application_id}/emojis/{emoji_id}',
    ],
    input: { ...application, emoji_id: snowflake('Emoji').optional() },
    run: (rest, { application_id, emoji_id }) =>
      rest.request(
        'GET',
        `/applications/${application_id}/emojis${emoji_id === undefined ? '' : `/${emoji_id}`}`,
      ),
  }),
  defineTool({
    name: 'discord_create_application_emoji',
    toolset: 'applications',
    command: ['app-emoji', 'create'],
    title: 'Upload an application emoji',
    description: 'Upload an emoji the application owns, as an image of at most 256 KiB.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /applications/{application_id}/emojis'],
    input: { ...application, name: emojiName, image: imageDataUri },
    run: (rest, { application_id, ...body }) =>
      rest.request('POST', `/applications/${application_id}/emojis`, { body }),
  }),
  defineTool({
    name: 'discord_edit_application_emoji',
    toolset: 'applications',
    command: ['app-emoji', 'edit'],
    title: 'Rename an application emoji',
    description: 'Rename an emoji the application owns.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /applications/{application_id}/emojis/{emoji_id}'],
    input: { ...application, emoji_id: snowflake('Emoji'), name: emojiName },
    run: (rest, { application_id, emoji_id, name }) =>
      rest.request('PATCH', `/applications/${application_id}/emojis/${emoji_id}`, {
        body: { name },
      }),
  }),
  defineTool({
    name: 'discord_delete_application_emoji',
    toolset: 'applications',
    command: ['app-emoji', 'delete'],
    title: 'Delete an application emoji',
    description: 'Delete an emoji the application owns.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['DELETE /applications/{application_id}/emojis/{emoji_id}'],
    input: { ...application, emoji_id: snowflake('Emoji') },
    run: (rest, { application_id, emoji_id }) =>
      rest.request('DELETE', `/applications/${application_id}/emojis/${emoji_id}`),
  }),
  defineTool({
    name: 'discord_get_role_connection_metadata',
    toolset: 'applications',
    command: ['app', 'role-connection-metadata'],
    title: 'Get role connection metadata',
    description:
      'Get the metadata fields an application defines for linked roles, which guilds can require.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /applications/{application_id}/role-connections/metadata'],
    input: application,
    run: (rest, { application_id }) =>
      rest.request('GET', `/applications/${application_id}/role-connections/metadata`),
  }),
  defineTool({
    name: 'discord_set_role_connection_metadata',
    toolset: 'applications',
    command: ['app', 'set-role-connection-metadata'],
    title: 'Set role connection metadata',
    description:
      'Replace the metadata fields an application defines for linked roles. Each has type (1 to 8), key, name and description.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PUT /applications/{application_id}/role-connections/metadata'],
    input: {
      ...application,
      metadata: z
        .array(
          z.looseObject({
            type: z.int().min(1).max(8),
            key: z.string().regex(/^[a-z0-9_]{1,50}$/),
            name: z.string().min(1).max(100),
            description: z.string().min(1).max(200),
          }),
        )
        .max(5)
        .describe(
          'Up to 5 fields. type compares the value of a user with the one a guild sets: 1 integer <=, 2 integer >=, 3 integer ==, 4 integer !=, 5 date <= days ago, 6 date >= days ago, 7 boolean ==, 8 boolean !=',
        ),
    },
    run: (rest, { application_id, metadata }) =>
      rest.request('PUT', `/applications/${application_id}/role-connections/metadata`, {
        body: metadata,
      }),
  }),
  defineTool({
    name: 'discord_get_gateway',
    toolset: 'applications',
    command: ['app', 'gateway'],
    title: 'Get the Gateway URL',
    description:
      "Get the Gateway URL, with the bot's recommended shard count and remaining session starts unless shards is false.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /gateway/bot', 'GET /gateway'],
    input: {
      shards: z
        .boolean()
        .optional()
        .describe('Include the shard and session start limits; true by default'),
    },
    run: (rest, { shards }) => rest.request('GET', shards === false ? '/gateway' : '/gateway/bot'),
  }),
  defineTool({
    name: 'discord_get_oauth2_application',
    toolset: 'applications',
    command: ['app', 'oauth-app'],
    title: "Get the bot's OAuth2 application",
    description: "Get the bot's application as OAuth2 describes it, with its owner and team.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /oauth2/applications/@me'],
    input: {},
    run: (rest) => rest.request('GET', '/oauth2/applications/@me'),
  }),
]
