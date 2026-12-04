import { z } from 'zod'
import { searchMessages } from '../../message/search-messages'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'
import { searchFilters, searchQuery } from '../search-filters'

const ACCEPTED = 2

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
    description: 'Start a group DM with up to 9 other users, who must be your friends.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /users/@me/channels'],
    input: { recipients: z.array(snowflake('User')).min(2).max(9) },
    run: (rest, { recipients }) =>
      rest.request('POST', '/users/@me/channels', { body: { recipients } }),
  }),
  defineTool({
    name: 'discord_add_group_dm_recipient',
    toolset: 'user-dms',
    command: ['group-dm', 'add'],
    title: 'Add someone to a group DM',
    description:
      'Add a friend to a group DM. Used on a DM, it makes a new group DM with both users.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/recipients/{user_id}'],
    input: { channel_id: snowflake('Channel'), user_id: snowflake('User') },
    run: (rest, { channel_id, user_id }) => rest.request('PUT', recipientPath(channel_id, user_id)),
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
]
