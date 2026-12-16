import { z } from 'zod'
import { attachmentUploads, messageFiles } from '../../message/message-files'
import { defineTool } from '../define-tool'
import { messageContent, snowflake } from '../fields'
import { messageComponents } from '../message-components'
import {
  flagBits,
  messageFlags,
  messageNonce,
  sharedClientTheme,
  stickerIds,
  tts,
} from '../message-options'
import { messagePoll } from '../message-poll'

const BOT_ONLY = ['bot'] as const
const lobby = { lobby_id: snowflake('Lobby') }
const metadataMap = (owner: string) =>
  z
    .record(z.string(), z.string().max(1024))
    .refine((metadata) => Object.keys(metadata).length <= 25, 'At most 25 keys')
    .nullable()
    .optional()
    .describe(`Up to 25 string values the game keeps on the ${owner}`)
const lobbyMetadata = metadataMap('lobby')
const memberMetadata = metadataMap('member')
const lobbyFlags = z
  .literal(1)
  .nullable()
  .optional()
  .describe(
    'Lobby flags: 1 makes members authorize the application before they can send messages in the linked channel; null clears it',
  )
const memberFlags = z
  .literal(1)
  .nullable()
  .optional()
  .describe('Member flags: 1 lets the member link a text channel to the lobby; null clears it')
const lobbySettings = {
  name: z.string().max(100).nullable().optional(),
  metadata: lobbyMetadata,
  idle_timeout_seconds: z
    .int()
    .min(5)
    .max(604800)
    .nullable()
    .optional()
    .describe('Seconds without members before the lobby is deleted'),
  flags: lobbyFlags,
  override_event_webhooks_url: z
    .url()
    .max(512)
    .nullable()
    .optional()
    .describe("URL that receives this lobby's webhook events instead of the application's"),
}
const member = z.strictObject({
  id: snowflake('User'),
  metadata: memberMetadata,
  flags: memberFlags,
  additional_name: z
    .string()
    .min(1)
    .max(80)
    .nullable()
    .optional()
    .describe('Extra name shown with the member in the lobby, up to 80 characters'),
})
const EXTERNAL_AUTH_TYPES = [
  'OIDC',
  'EPIC_ONLINE_SERVICES_ACCESS_TOKEN',
  'EPIC_ONLINE_SERVICES_ID_TOKEN',
  'STEAM_SESSION_TICKET',
  'UNITY_SERVICES_ID_TOKEN',
  'DISCORD_BOT_ISSUED_ACCESS_TOKEN',
  'APPLE_ID_TOKEN',
  'PLAYSTATION_NETWORK_ID_TOKEN',
] as const
const externalAuth = {
  external_auth_type: z
    .enum(EXTERNAL_AUTH_TYPES)
    .optional()
    .describe('Kind of external identity token; leave out to name the player by external_user_id'),
  external_auth_token: z
    .string()
    .min(1)
    .max(10240)
    .optional()
    .describe('The external identity token, needed with external_auth_type'),
  client_id: snowflake('Application').optional().describe('Needed with external_auth_type'),
  client_secret: z
    .string()
    .optional()
    .describe('The application secret, for applications that are not public clients'),
}
/** Checks that an external identity token comes with what Discord needs to verify it. */
const externalIdentity = (input: {
  external_auth_type?: (typeof EXTERNAL_AUTH_TYPES)[number]
  external_auth_token?: string
  client_id?: string
  client_secret?: string
}) => {
  const { external_auth_type, external_auth_token, client_id, client_secret } = input
  if (external_auth_type === undefined) return undefined
  if (external_auth_token === undefined || client_id === undefined) {
    throw new Error('external_auth_type needs external_auth_token and client_id.')
  }
  return { external_auth_type, external_auth_token, client_id, client_secret }
}

const moderationMetadata = z
  .record(z.string(), z.string().max(2000))
  .describe('Up to 5 string values from your moderation system')

export const socialSdkTools = [
  defineTool({
    name: 'discord_create_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'create'],
    title: 'Create a lobby',
    description:
      'Create a Social SDK lobby, a group chat for players of a game, with up to 25 members.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /lobbies'],
    input: {
      ...lobbySettings,
      members: z.array(member).max(25).optional().describe('Up to 25 members to start with'),
    },
    run: (rest, body) => rest.request('POST', '/lobbies', { body }),
  }),
  defineTool({
    name: 'discord_join_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'join'],
    title: 'Create or join a lobby by secret',
    description:
      'Join the lobby that has a secret, creating it when none has. The secret is any string the game shares between players.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PUT /lobbies'],
    input: {
      secret: z
        .string()
        .min(1)
        .max(250)
        .describe('Any string up to 250 characters the game shares between the players'),
      name: z.string().max(100).nullable().optional(),
      lobby_metadata: lobbyMetadata,
      member_metadata: memberMetadata,
      idle_timeout_seconds: lobbySettings.idle_timeout_seconds,
      flags: lobbyFlags,
    },
    run: (rest, body) => rest.request('PUT', '/lobbies', { body }),
  }),
  defineTool({
    name: 'discord_get_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'get'],
    title: 'Get a lobby',
    description: 'Get a lobby with its members and metadata.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /lobbies/{lobby_id}'],
    input: lobby,
    run: (rest, { lobby_id }) => rest.request('GET', `/lobbies/${lobby_id}`),
  }),
  defineTool({
    name: 'discord_edit_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'edit'],
    title: 'Edit a lobby',
    description:
      "Change a lobby's settings. members, when given, replaces the whole member list. Fields left out stay as they are.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /lobbies/{lobby_id}'],
    input: {
      ...lobby,
      ...lobbySettings,
      members: z
        .array(member)
        .max(25)
        .optional()
        .describe('Up to 25 members, replacing every current member'),
    },
    run: (rest, { lobby_id, ...body }) => rest.request('PATCH', `/lobbies/${lobby_id}`, { body }),
  }),
  defineTool({
    name: 'discord_delete_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'delete'],
    title: 'Delete a lobby',
    description: 'Delete a lobby and its messages.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['DELETE /lobbies/{lobby_id}'],
    input: lobby,
    run: (rest, { lobby_id }) => rest.request('DELETE', `/lobbies/${lobby_id}`),
  }),
  defineTool({
    name: 'discord_link_lobby_channel',
    toolset: 'social-sdk',
    command: ['lobby', 'link-channel'],
    title: 'Link a lobby to a channel',
    description:
      'Link a lobby to a text channel, so its messages show in both, or unlink it with null. With the bot token, the channel must be in a guild the bot is in.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /lobbies/{lobby_id}/channel-linking'],
    input: {
      ...lobby,
      channel_id: snowflake('Channel')
        .nullable()
        .describe('Channel ID (snowflake), or null to unlink'),
    },
    run: (rest, { lobby_id, channel_id }) =>
      rest.request('PATCH', `/lobbies/${lobby_id}/channel-linking`, { body: { channel_id } }),
  }),
  defineTool({
    name: 'discord_leave_lobby',
    toolset: 'social-sdk',
    command: ['lobby', 'leave'],
    title: 'Leave a lobby',
    description: 'Remove the account from a lobby.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['DELETE /lobbies/{lobby_id}/members/@me'],
    input: lobby,
    run: (rest, { lobby_id }) => rest.request('DELETE', `/lobbies/${lobby_id}/members/@me`),
  }),
  defineTool({
    name: 'discord_add_lobby_member',
    toolset: 'social-sdk',
    command: ['lobby', 'add-member'],
    title: 'Add or update a lobby member',
    description: 'Add a user to a lobby, or change the metadata and flags of a member.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PUT /lobbies/{lobby_id}/members/{user_id}'],
    input: {
      ...lobby,
      user_id: snowflake('User'),
      metadata: memberMetadata,
      flags: memberFlags,
      additional_name: member.shape.additional_name,
    },
    run: (rest, { lobby_id, user_id, ...body }) =>
      rest.request('PUT', `/lobbies/${lobby_id}/members/${user_id}`, { body }),
  }),
  defineTool({
    name: 'discord_remove_lobby_member',
    toolset: 'social-sdk',
    command: ['lobby', 'remove-member'],
    title: 'Remove a lobby member',
    description: 'Remove a user from a lobby.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['DELETE /lobbies/{lobby_id}/members/{user_id}'],
    input: { ...lobby, user_id: snowflake('User') },
    run: (rest, { lobby_id, user_id }) =>
      rest.request('DELETE', `/lobbies/${lobby_id}/members/${user_id}`),
  }),
  defineTool({
    name: 'discord_update_lobby_members',
    toolset: 'social-sdk',
    command: ['lobby', 'update-members'],
    title: 'Add, change or remove lobby members',
    description:
      'Add, change or remove up to 25 members of a lobby at once. A member with remove_member: true is removed.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /lobbies/{lobby_id}/members/bulk'],
    input: {
      ...lobby,
      members: z
        .array(member.extend({ remove_member: z.boolean().nullable().optional() }))
        .min(1)
        .max(25)
        .describe('1 to 25 members to add, change, or remove with remove_member: true'),
    },
    run: (rest, { lobby_id, members }) =>
      rest.request('POST', `/lobbies/${lobby_id}/members/bulk`, { body: members }),
  }),
  defineTool({
    name: 'discord_create_lobby_invite',
    toolset: 'social-sdk',
    command: ['lobby', 'invite'],
    title: 'Invite to the linked channel',
    description:
      "Create an invite to the guild of a lobby's linked channel, for a member when user_id is given, otherwise for the account.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'POST /lobbies/{lobby_id}/members/@me/invites',
      'POST /lobbies/{lobby_id}/members/{user_id}/invites',
    ],
    input: { ...lobby, user_id: snowflake('User').optional() },
    run: (rest, { lobby_id, user_id }) =>
      rest.request('POST', `/lobbies/${lobby_id}/members/${user_id ?? '@me'}/invites`),
  }),
  defineTool({
    name: 'discord_get_lobby_messages',
    toolset: 'social-sdk',
    command: ['lobby', 'messages'],
    title: 'Get lobby messages',
    description: 'Get the latest messages of a lobby, newest first.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /lobbies/{lobby_id}/messages'],
    input: { ...lobby, limit: z.int().min(1).max(200).optional().describe('At most 200') },
    run: (rest, { lobby_id, limit }) =>
      rest.request('GET', `/lobbies/${lobby_id}/messages`, { query: { limit } }),
  }),
  defineTool({
    name: 'discord_send_lobby_message',
    toolset: 'social-sdk',
    command: ['lobby', 'send'],
    title: 'Send a lobby message',
    description:
      'Send a message to a lobby, with content, embeds, files, components, a poll or stickers.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /lobbies/{lobby_id}/messages'],
    input: {
      ...lobby,
      ...messageContent,
      reply_to: snowflake('Message').optional().describe('Reply to this message in the lobby'),
      files: messageFiles,
      components: messageComponents,
      poll: messagePoll,
      sticker_ids: stickerIds,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'SUPPRESS_NOTIFICATIONS', 'IS_COMPONENTS_V2']),
      tts,
      ...messageNonce,
      shared_client_theme: sharedClientTheme,
    },
    run: (rest, { lobby_id, reply_to, flags, files, ...body }) => {
      const upload = files && attachmentUploads(files)
      return rest.request('POST', `/lobbies/${lobby_id}/messages`, {
        body: {
          ...body,
          message_reference:
            reply_to === undefined
              ? undefined
              : { message_id: reply_to, fail_if_not_exists: false },
          flags: flagBits(flags),
          attachments: upload?.attachments,
        },
        files: upload?.uploads,
      })
    },
  }),
  defineTool({
    name: 'discord_set_message_moderation_metadata',
    toolset: 'social-sdk',
    command: ['lobby', 'moderate-message'],
    title: 'Attach moderation metadata to a message',
    description:
      'Attach values from your own moderation system to a message: a lobby message when lobby_id is given, otherwise a DM between two players, named by both user IDs.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'PUT /lobbies/{lobby_id}/messages/{message_id}/moderation-metadata',
      'PUT /partner-sdk/dms/{user_id_1}/{user_id_2}/messages/{message_id}/moderation-metadata',
    ],
    input: {
      message_id: snowflake('Message'),
      lobby_id: snowflake('Lobby').optional(),
      user_ids: z
        .array(snowflake('User'))
        .length(2)
        .optional()
        .describe('The two users of the DM, when the message is not in a lobby'),
      metadata: moderationMetadata,
    },
    run: (rest, { message_id, lobby_id, user_ids, metadata }) => {
      if (lobby_id !== undefined) {
        return rest.request(
          'PUT',
          `/lobbies/${lobby_id}/messages/${message_id}/moderation-metadata`,
          { body: metadata },
        )
      }
      if (user_ids === undefined) throw new Error('Give lobby_id, or user_ids for a DM.')
      const [first, second] = user_ids
      return rest.request(
        'PUT',
        `/partner-sdk/dms/${first}/${second}/messages/${message_id}/moderation-metadata`,
        { body: metadata },
      )
    },
  }),
  defineTool({
    name: 'discord_get_provisional_token',
    toolset: 'social-sdk',
    command: ['provisional-account', 'token'],
    title: 'Get a provisional account token',
    description:
      "Get an access token for a player's provisional account, creating the account if needed, from your game's own user ID, or from an external identity token such as OIDC or Steam when external_auth_type is given. The token is a credential.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /partner-sdk/token/bot', 'POST /partner-sdk/token'],
    input: {
      external_user_id: z
        .string()
        .min(1)
        .max(1024)
        .optional()
        .describe("Your game's ID for the player"),
      preferred_global_name: z
        .string()
        .optional()
        .describe('Display name for a new provisional account'),
      provisional_user_id: snowflake('Provisional user').optional(),
      ...externalAuth,
    },
    run: (rest, input) => {
      const external = externalIdentity(input)
      if (external !== undefined) {
        return rest.request('POST', '/partner-sdk/token', { body: external })
      }
      const { external_user_id, preferred_global_name, provisional_user_id } = input
      if (external_user_id === undefined) {
        throw new Error('Give external_user_id, or external_auth_type with its token.')
      }
      return rest.request('POST', '/partner-sdk/token/bot', {
        body: { external_user_id, preferred_global_name, provisional_user_id },
      })
    },
  }),
  defineTool({
    name: 'discord_unmerge_provisional_account',
    toolset: 'social-sdk',
    command: ['provisional-account', 'unmerge'],
    title: 'Unmerge a provisional account',
    description:
      "Split a player's provisional account off the Discord account it was merged into, by your game's user ID, or by an external identity token when external_auth_type is given.",
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: [
      'POST /partner-sdk/provisional-accounts/unmerge/bot',
      'POST /partner-sdk/provisional-accounts/unmerge',
    ],
    input: {
      external_user_id: z
        .string()
        .min(1)
        .max(1024)
        .optional()
        .describe("Your game's ID for the player"),
      ...externalAuth,
    },
    run: (rest, input) => {
      const external = externalIdentity(input)
      if (external !== undefined) {
        return rest.request('POST', '/partner-sdk/provisional-accounts/unmerge', {
          body: external,
        })
      }
      if (input.external_user_id === undefined) {
        throw new Error('Give external_user_id, or external_auth_type with its token.')
      }
      return rest.request('POST', '/partner-sdk/provisional-accounts/unmerge/bot', {
        body: { external_user_id: input.external_user_id },
      })
    },
  }),
]
