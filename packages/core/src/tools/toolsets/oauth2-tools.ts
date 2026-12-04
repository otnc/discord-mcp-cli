import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake } from '../fields'

/**
 * For routes Discord only answers with an OAuth2 access token. The spec also
 * lists bot tokens for /oauth2/@me and /oauth2/userinfo, but Discord answers
 * those with 401 Missing Access.
 */
const OAUTH_ONLY = ['oauth'] as const

const nullableText = (max: number, description: string) =>
  z.string().max(max).nullable().optional().describe(description)

export const oauth2Tools = [
  defineTool({
    name: 'discord_get_oauth2_authorization',
    toolset: 'oauth2',
    command: ['oauth', 'authorization'],
    title: 'Get the current authorization',
    description:
      'Get the application the OAuth2 access token belongs to, its scopes, when it expires, and the user who authorized it if the identify scope was granted.',
    profileTypes: OAUTH_ONLY,
    access: 'read',
    routes: ['GET /oauth2/@me'],
    input: {},
    run: (rest) => rest.request('GET', '/oauth2/@me'),
  }),
  defineTool({
    name: 'discord_get_oauth2_public_keys',
    toolset: 'oauth2',
    command: ['oauth', 'keys'],
    title: 'Get the OAuth2 public keys',
    description:
      'Get the public keys, as a JSON Web Key Set, that Discord signs OpenID Connect ID tokens with. Discord answers this without credentials.',
    profileTypes: ['bot', 'user', 'oauth'],
    access: 'read',
    routes: ['GET /oauth2/keys'],
    input: {},
    run: (rest) => rest.request('GET', '/oauth2/keys'),
  }),
  defineTool({
    name: 'discord_get_openid_userinfo',
    toolset: 'oauth2',
    command: ['oauth', 'userinfo'],
    title: 'Get the OpenID Connect user info',
    description:
      'Get the OpenID Connect claims of the user who authorized the token, such as sub and preferred_username. Needs the openid scope, and email for the email claims.',
    profileTypes: OAUTH_ONLY,
    access: 'read',
    routes: ['GET /oauth2/userinfo'],
    input: {},
    run: (rest) => rest.request('GET', '/oauth2/userinfo'),
  }),
  defineTool({
    name: 'discord_get_my_member',
    toolset: 'oauth2',
    command: ['oauth', 'member'],
    title: 'Get your member in a guild',
    description:
      'Get the member object of the user who authorized the token in a guild they are in, with their nickname, roles and join date. Needs the guilds.members.read scope.',
    profileTypes: OAUTH_ONLY,
    access: 'read',
    routes: ['GET /users/@me/guilds/{guild_id}/member'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/users/@me/guilds/${guild_id}/member`),
  }),
  defineTool({
    name: 'discord_list_my_entitlements',
    toolset: 'oauth2',
    command: ['oauth', 'entitlements'],
    title: 'List your entitlements to an application',
    description:
      "List the user's entitlements to an application's SKUs, such as subscriptions and purchased items. Needs the applications.entitlements scope.",
    profileTypes: OAUTH_ONLY,
    access: 'read',
    routes: ['GET /users/@me/applications/{application_id}/entitlements'],
    input: {
      application_id: snowflake('Application'),
      sku_ids: z.array(snowflake('SKU')).max(100).optional().describe('Only these SKUs'),
      exclude_consumed: z.boolean().optional().describe('Leave out consumed one-time purchases'),
    },
    run: (rest, { application_id, sku_ids, exclude_consumed }) =>
      rest.request('GET', `/users/@me/applications/${application_id}/entitlements`, {
        query: { sku_ids: sku_ids?.join(','), exclude_consumed },
      }),
  }),
  defineTool({
    name: 'discord_get_my_role_connection',
    toolset: 'oauth2',
    command: ['oauth', 'role-connection'],
    title: 'Get your role connection',
    description:
      'Get the role connection an application stored for the user: the platform name and username, and the metadata that linked roles check. Needs the role_connections.write scope, and the token must belong to that application.',
    profileTypes: OAUTH_ONLY,
    access: 'read',
    routes: ['GET /users/@me/applications/{application_id}/role-connection'],
    input: { application_id: snowflake('Application') },
    run: (rest, { application_id }) =>
      rest.request('GET', `/users/@me/applications/${application_id}/role-connection`),
  }),
  defineTool({
    name: 'discord_set_my_role_connection',
    toolset: 'oauth2',
    command: ['oauth', 'set-role-connection'],
    title: 'Set your role connection',
    description:
      "Store the user's role connection for an application. Linked roles compare the metadata with the application's role connection metadata records, which discord_set_role_connection_metadata defines. Fields left out are cleared. Needs the role_connections.write scope.",
    profileTypes: OAUTH_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/applications/{application_id}/role-connection'],
    input: {
      application_id: snowflake('Application'),
      platform_name: nullableText(50, 'Name of the platform the account is on'),
      platform_username: nullableText(100, "The user's name on that platform"),
      metadata: z
        .record(z.string().min(1), z.string().min(1).max(100))
        .refine((metadata) => Object.keys(metadata).length <= 5, 'At most 5 metadata keys')
        .nullable()
        .optional()
        .describe(
          'Values by metadata key, as strings: integers, ISO 8601 dates, or 1 and 0 for booleans',
        ),
    },
    run: (rest, { application_id, ...body }) =>
      rest.request('PUT', `/users/@me/applications/${application_id}/role-connection`, { body }),
  }),
  defineTool({
    name: 'discord_delete_my_role_connection',
    toolset: 'oauth2',
    command: ['oauth', 'delete-role-connection'],
    title: 'Delete your role connection',
    description:
      'Delete the role connection an application stored for the user, so linked roles that need it no longer match. Needs the role_connections.write scope.',
    profileTypes: OAUTH_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/applications/{application_id}/role-connection'],
    input: { application_id: snowflake('Application') },
    run: (rest, { application_id }) =>
      rest.request('DELETE', `/users/@me/applications/${application_id}/role-connection`),
  }),
]
