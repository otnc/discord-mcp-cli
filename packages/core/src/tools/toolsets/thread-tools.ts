import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'
import { searchSlop } from '../search-filters'

const pageSize = (max: number) => z.int().min(1).max(max).optional().describe(`At most ${max}`)

export const threadTools = [
  defineTool({
    name: 'discord_list_thread_members',
    toolset: 'threads',
    command: ['thread', 'members'],
    title: 'List thread members',
    description:
      'List the members of a thread, oldest first, in pages after a user ID. with_member adds each guild member. Bots need the Server Members intent.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/thread-members'],
    input: {
      thread_id: snowflake('Thread'),
      with_member: z.boolean().optional().describe('Include each guild member'),
      after: snowflake('User').optional().describe('Return members after this user ID'),
      limit: pageSize(100),
    },
    run: (rest, { thread_id, ...query }) =>
      rest.request('GET', `/channels/${thread_id}/thread-members`, { query }),
  }),
  defineTool({
    name: 'discord_get_thread_member',
    toolset: 'threads',
    command: ['thread', 'member'],
    title: 'Get a thread member',
    description: 'Get one member of a thread, failing when the user is not in it.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/thread-members/{user_id}'],
    input: {
      thread_id: snowflake('Thread'),
      user_id: snowflake('User'),
      with_member: z.boolean().optional().describe('Include the guild member'),
    },
    run: (rest, { thread_id, user_id, with_member }) =>
      rest.request('GET', `/channels/${thread_id}/thread-members/${user_id}`, {
        query: { with_member },
      }),
  }),
  defineTool({
    name: 'discord_add_thread_member',
    toolset: 'threads',
    command: ['thread', 'add-member'],
    title: 'Add a member to a thread',
    description:
      'Add a guild member to a thread. Needs permission to send messages in the thread; the thread must not be archived.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/thread-members/{user_id}'],
    input: { thread_id: snowflake('Thread'), user_id: snowflake('User') },
    run: (rest, { thread_id, user_id }) =>
      rest.request('PUT', `/channels/${thread_id}/thread-members/${user_id}`),
  }),
  defineTool({
    name: 'discord_remove_thread_member',
    toolset: 'threads',
    command: ['thread', 'remove-member'],
    title: 'Remove a member from a thread',
    description:
      'Remove a member from a thread. Needs Manage Threads, or to be the creator of a private thread.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /channels/{channel_id}/thread-members/{user_id}'],
    input: { thread_id: snowflake('Thread'), user_id: snowflake('User') },
    run: (rest, { thread_id, user_id }) =>
      rest.request('DELETE', `/channels/${thread_id}/thread-members/${user_id}`),
  }),
  defineTool({
    name: 'discord_leave_thread',
    toolset: 'threads',
    command: ['thread', 'leave'],
    title: 'Leave a thread',
    description: 'Remove the account from a thread it joined.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /channels/{channel_id}/thread-members/@me'],
    input: { thread_id: snowflake('Thread') },
    run: (rest, { thread_id }) =>
      rest.request('DELETE', `/channels/${thread_id}/thread-members/@me`),
  }),
  defineTool({
    name: 'discord_search_threads',
    toolset: 'threads',
    command: ['thread', 'search'],
    title: 'Search threads',
    description:
      'Search the threads of a text, forum or media channel by name and forum tags, including archived ones unless archived is false.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/threads/search'],
    input: {
      channel_id: snowflake('Parent channel'),
      name: z.string().max(100).optional().describe('Words to find in the thread name'),
      slop: searchSlop,
      tag: z.array(snowflake('Forum tag')).optional().describe('Forum tag IDs'),
      tag_setting: z
        .enum(['match_some', 'match_all'])
        .optional()
        .describe('Whether a thread needs any or all of the tags'),
      archived: z.boolean().optional().describe('Only archived threads, or only active ones'),
      sort_by: z
        .enum(['relevance', 'creation_time', 'last_message_time', 'archive_time'])
        .optional()
        .describe('What to sort the threads by'),
      sort_order: z
        .enum(['asc', 'desc'])
        .optional()
        .describe('asc for oldest or least relevant first, desc for newest or most relevant first'),
      limit: pageSize(25),
      offset: z.int().min(0).max(9975).optional().describe('Results to skip, for paging'),
      before: snowflake('Thread').optional().describe('Only threads created before this thread ID'),
      after: snowflake('Thread').optional().describe('Only threads created after this thread ID'),
    },
    run: (rest, { channel_id, before, after, ...query }) =>
      rest.request('GET', `/channels/${channel_id}/threads/search`, {
        query: { ...query, max_id: before, min_id: after },
      }),
  }),
  defineTool({
    name: 'discord_list_my_archived_threads',
    toolset: 'threads',
    command: ['thread', 'list-joined-archived'],
    title: 'List archived private threads I joined',
    description:
      'List the archived private threads of a channel that the account has joined, newest first, in pages before a thread ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/users/@me/threads/archived/private'],
    input: {
      channel_id: snowflake('Parent channel'),
      before: snowflake('Thread').optional().describe('Return threads before this thread ID'),
      limit: z.int().min(2).max(100).optional().describe('Most threads to return, 2 to 100'),
    },
    run: (rest, { channel_id, ...query }) =>
      rest.request('GET', `/channels/${channel_id}/users/@me/threads/archived/private`, {
        query,
      }),
  }),
]
