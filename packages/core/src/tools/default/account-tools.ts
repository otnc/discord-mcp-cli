import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

export const accountTools = [
  defineTool({
    name: 'discord_get_current_user',
    toolset: 'default',
    command: ['user', 'me'],
    title: 'Get the current user',
    description:
      'Get the account the profile is signed in as: the bot, the user, or for an OAuth2 profile the user who authorized the token (identify scope).',
    profileTypes: ['bot', 'user', 'oauth'],
    access: 'read',
    routes: ['GET /users/@me'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me'),
  }),
  defineTool({
    name: 'discord_get_user',
    toolset: 'default',
    command: ['user', 'get'],
    title: 'Get a user',
    description: 'Get the public profile of any user by ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /users/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('GET', `/users/${user_id}`),
  }),
  defineTool({
    name: 'discord_list_guilds',
    toolset: 'default',
    command: ['guild', 'list'],
    title: 'List guilds',
    description:
      'List the guilds (servers) the account is a member of, up to 200 per call. An OAuth2 profile needs the guilds scope.',
    profileTypes: ['bot', 'user', 'oauth'],
    access: 'read',
    routes: ['GET /users/@me/guilds'],
    input: {
      after: snowflake('Guild').optional().describe('Return guilds after this guild ID'),
      before: snowflake('Guild').optional().describe('Return guilds before this guild ID'),
      limit: z
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe('Most guilds to return, 1 to 200 (default 200)'),
      shard: z
        .int()
        .min(0)
        .optional()
        .describe(
          'Return only the guilds of this shard, 0 to max_concurrency - 1; a bot with large bot sharding needs it',
        ),
    },
    run: (rest, query) =>
      rest.request('GET', '/users/@me/guilds', { query: { ...query, with_counts: true } }),
  }),
  defineTool({
    name: 'discord_open_dm',
    toolset: 'default',
    command: ['dm', 'open'],
    title: 'Open a DM channel',
    description:
      'Get or create the DM channel with a user, to send messages to it with discord_send_message. A bot can only DM users who share a guild with it.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /users/@me/channels'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) =>
      rest.request('POST', '/users/@me/channels', { body: { recipient_id: user_id } }),
  }),
  defineTool({
    name: 'discord_get_dm_channel',
    toolset: 'default',
    command: ['dm', 'get'],
    title: 'Get a DM channel',
    description:
      'Get the DM channel the account already has with a user, without creating one as discord_open_dm does.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /users/@me/dms/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('GET', `/users/@me/dms/${user_id}`),
  }),
]
