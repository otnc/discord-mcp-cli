import { z } from 'zod'
import { searchMessages } from '../../message/search-messages'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake, USER_ONLY } from '../fields'
import { searchFilters, searchQuery } from '../search-filters'

const ACCEPTED = 2

const DM = 1
const GROUP_DM = 3
const ChannelTypeSchema = z.looseObject({ type: z.int() })

const recipientPath = (channelId: string, userId: string) =>
  `/channels/${channelId}/recipients/${userId}`

export const userDmTools = [
  defineTool({
    name: 'discord_list_dms',
    toolset: 'user-dms',
    command: ['dm', 'list'],
    title: 'List DMs and group DMs',
    description: 'List your open DM and group DM channels, with their recipients.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/channels'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/channels'),
  }),
  defineTool({
    name: 'discord_create_group_dm',
    toolset: 'user-dms',
    command: ['group-dm', 'create'],
    title: 'Create a group DM',
    description:
      'Start a group DM. A user account gives recipients, up to 9 friends. A bot gives access_tokens of users who authorized it with the gdm.join scope, and may name them with nicks.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /users/@me/channels'],
    input: {
      recipients: z
        .array(snowflake('User'))
        .min(2)
        .max(9)
        .optional()
        .describe('For a user account: 2 to 9 friends to add, not counting yourself'),
      access_tokens: z
        .array(z.string().min(1))
        .min(1)
        .max(10)
        .optional()
        .describe('OAuth2 access tokens with the gdm.join scope, one per user'),
      nicks: z
        .record(z.string().regex(/^\d{17,20}$/), z.string())
        .optional()
        .describe('Nicknames in the group DM, by user ID'),
    },
    run: (rest, body) => {
      if ((body.recipients === undefined) === (body.access_tokens === undefined)) {
        throw new Error('Give recipients or access_tokens, but not both.')
      }
      return rest.request('POST', '/users/@me/channels', { body })
    },
  }),
  defineTool({
    name: 'discord_add_group_dm_recipient',
    toolset: 'user-dms',
    command: ['group-dm', 'add'],
    title: 'Add someone to a group DM',
    description:
      'Add a friend to a group DM; used on a DM, it makes a new group DM with both users. A bot gives the access_token of a user who authorized it with the gdm.join scope.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/recipients/{user_id}'],
    input: {
      channel_id: snowflake('Channel'),
      user_id: snowflake('User'),
      access_token: z
        .string()
        .min(1)
        .optional()
        .describe("The user's OAuth2 access token with the gdm.join scope, for a bot"),
      nick: z.string().optional().describe('Nickname of the user in the group DM'),
    },
    run: (rest, { channel_id, user_id, ...body }) =>
      rest.request('PUT', recipientPath(channel_id, user_id), {
        body: Object.keys(body).length === 0 ? undefined : body,
      }),
  }),
  defineTool({
    name: 'discord_remove_group_dm_recipient',
    toolset: 'user-dms',
    command: ['group-dm', 'remove'],
    title: 'Remove someone from a group DM',
    description: 'Remove a user from a group DM you own.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /channels/{channel_id}/recipients/{user_id}'],
    input: { channel_id: snowflake('Channel'), user_id: snowflake('User') },
    run: (rest, { channel_id, user_id }) =>
      rest.request('DELETE', recipientPath(channel_id, user_id)),
  }),
  defineTool({
    name: 'discord_close_dm',
    toolset: 'user-dms',
    command: ['dm', 'close'],
    title: 'Close a DM or leave a group DM',
    description:
      'Close a DM, which keeps its messages and opens again with a new message, or leave a group DM, where getting back in needs someone in it to add you.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['GET /channels/{channel_id}', 'DELETE /channels/{channel_id}'],
    input: {
      channel_id: snowflake('DM or group DM channel'),
      silent: z
        .boolean()
        .optional()
        .describe('Leave a group DM without the system message that says so'),
    },
    run: async (rest, { channel_id, silent }) => {
      // The same route deletes a guild channel for everyone, so the channel type is checked first.
      const { type } = ChannelTypeSchema.parse(await rest.request('GET', `/channels/${channel_id}`))
      if (type !== DM && type !== GROUP_DM) {
        throw new Error(
          `Channel ${channel_id} is not a DM or group DM. discord_delete_channel deletes guild channels.`,
        )
      }
      return rest.request('DELETE', `/channels/${channel_id}`, { query: { silent } })
    },
  }),
  defineTool({
    name: 'discord_accept_message_request',
    toolset: 'user-dms',
    command: ['message-request', 'accept'],
    title: 'Accept a message request',
    description: 'Accept a DM from someone who is not your friend, moving it to your DMs.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/recipients/@me'],
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) =>
      rest.request('PUT', recipientPath(channel_id, '@me'), {
        body: { consent_status: ACCEPTED },
      }),
  }),
  defineTool({
    name: 'discord_reject_message_request',
    toolset: 'user-dms',
    command: ['message-request', 'reject'],
    title: 'Reject a message request',
    description: 'Reject a DM from someone who is not your friend, and delete it.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /channels/{channel_id}/recipients/@me'],
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) => rest.request('DELETE', recipientPath(channel_id, '@me')),
  }),
  defineTool({
    name: 'discord_search_dm_messages',
    toolset: 'user-dms',
    command: ['dm', 'search'],
    title: 'Search a DM',
    description:
      'Search the messages of a DM or group DM by text, author, mentions or attachments, newest first unless sorted by relevance. Returns total_results and up to 25 messages per call; page with offset. For guild channels, use discord_search_messages.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /channels/{channel_id}/messages/search'],
    input: { channel_id: snowflake('DM or group DM channel'), ...searchFilters },
    run: (rest, { channel_id, ...filters }) =>
      searchMessages(rest, { channelId: channel_id }, searchQuery(filters)),
  }),
  defineTool({
    name: 'discord_search_all_dms',
    toolset: 'user-dms',
    command: ['dm', 'search-all'],
    title: 'Search all DMs',
    description:
      'Search every DM and group DM at once by text, author, mentions or attachments, newest first unless sorted by relevance. Messages by users you blocked are left out. Returns total_results and up to 25 messages per call; page with offset.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['POST /users/@me/messages/search/tabs'],
    input: searchFilters,
    run: (rest, filters) => searchMessages(rest, { everyDm: true }, searchQuery(filters)),
  }),
]
