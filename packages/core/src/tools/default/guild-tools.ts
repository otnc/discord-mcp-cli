import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

export const guildTools = [
  defineTool({
    name: 'discord_get_guild',
    toolset: 'default',
    command: ['guild', 'get'],
    title: 'Get a guild',
    description: 'Get a guild, with approximate member and presence counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('GET', `/guilds/${guild_id}`, { query: { with_counts: true } }),
  }),
  defineTool({
    name: 'discord_list_channels',
    toolset: 'default',
    command: ['channel', 'list'],
    title: 'List channels',
    description: 'List the channels of a guild. Threads are not included.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/channels'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/channels`),
  }),
  defineTool({
    name: 'discord_list_roles',
    toolset: 'default',
    command: ['role', 'list'],
    title: 'List roles',
    description: 'List the roles of a guild with their permissions and positions.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/roles'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/roles`),
  }),
  defineTool({
    name: 'discord_get_member',
    toolset: 'default',
    command: ['member', 'get'],
    title: 'Get a member',
    description: 'Get a guild member: nickname, roles and join date.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/members/{user_id}'],
    input: { guild_id: snowflake('Guild'), user_id: snowflake('User') },
    run: (rest, { guild_id, user_id }) =>
      rest.request('GET', `/guilds/${guild_id}/members/${user_id}`),
  }),
  defineTool({
    name: 'discord_list_members',
    toolset: 'default',
    command: ['member', 'list'],
    title: 'List members',
    description:
      'List guild members in user ID order, up to 1000 per call. A bot needs the Server Members intent.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/members'],
    input: {
      guild_id: snowflake('Guild'),
      limit: z.int().min(1).max(1000).optional().describe('Number of members (default 1)'),
      after: snowflake('User').optional().describe('Return members after this user ID'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/members`, { query }),
  }),
  defineTool({
    name: 'discord_search_members',
    toolset: 'default',
    command: ['member', 'search'],
    title: 'Search members',
    description: 'Find guild members whose username or nickname starts with the query.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/members/search'],
    input: {
      guild_id: snowflake('Guild'),
      query: z.string().min(1).max(100),
      limit: z.int().min(1).max(1000).optional().describe('Number of members (default 1)'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/members/search`, { query }),
  }),
  defineTool({
    name: 'discord_list_active_threads',
    toolset: 'default',
    command: ['thread', 'list-active'],
    title: 'List active threads',
    description: 'List the active (not archived) threads of a guild that the account can see.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/threads/active'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/threads/active`),
  }),
]
