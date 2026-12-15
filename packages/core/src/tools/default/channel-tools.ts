import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, autoArchiveDuration, BOT_OR_USER, snowflake } from '../fields'

const PUBLIC_THREAD = 11
const PRIVATE_THREAD = 12

export const channelTools = [
  defineTool({
    name: 'discord_get_channel',
    toolset: 'default',
    command: ['channel', 'get'],
    title: 'Get a channel',
    description: 'Get a channel or thread by ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}'],
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) => rest.request('GET', `/channels/${channel_id}`),
  }),
  defineTool({
    name: 'discord_create_thread',
    toolset: 'default',
    command: ['thread', 'create'],
    title: 'Create a thread',
    description:
      'Start a thread: from a message when message_id is given, as a forum or media post when content is given, otherwise as an empty public or private thread in a text channel.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'POST /channels/{channel_id}/messages/{message_id}/threads',
      'POST /channels/{channel_id}/threads',
    ],
    input: {
      channel_id: snowflake('Channel'),
      name: z.string().min(1).max(100),
      message_id: snowflake('Message').optional().describe('Start the thread from this message'),
      content: z
        .string()
        .min(1)
        .max(2000)
        .optional()
        .describe('First message of a forum or media post'),
      applied_tags: z
        .array(snowflake('Forum tag'))
        .max(5)
        .optional()
        .describe(
          'Tags of a forum or media post, from available_tags of the channel; required where the channel requires tags',
        ),
      private: z.boolean().optional().describe('Create a private thread (text channels only)'),
      invitable: z
        .boolean()
        .optional()
        .describe('Whether members who are not moderators can add others to a private thread'),
      auto_archive_duration: autoArchiveDuration.optional(),
      rate_limit_per_user: z
        .int()
        .min(0)
        .max(21600)
        .optional()
        .describe('Slowmode: seconds a member waits between messages'),
    },
    run: (
      rest,
      {
        channel_id,
        name,
        message_id,
        content,
        applied_tags,
        invitable,
        private: isPrivate,
        ...settings
      },
    ) => {
      const isForumPost = content !== undefined && message_id === undefined
      if (applied_tags !== undefined && !isForumPost) {
        throw new Error(
          'applied_tags needs content and no message_id: only forum and media posts have tags.',
        )
      }
      if (invitable !== undefined && !isPrivate) {
        throw new Error('invitable needs private: only private threads have it.')
      }
      if (message_id !== undefined) {
        return rest.request('POST', `/channels/${channel_id}/messages/${message_id}/threads`, {
          body: { name, ...settings },
        })
      }
      // Without a message, Discord makes a private thread unless the type says otherwise.
      const kind =
        content === undefined
          ? { type: isPrivate ? PRIVATE_THREAD : PUBLIC_THREAD, invitable }
          : { message: { content }, applied_tags }
      return rest.request('POST', `/channels/${channel_id}/threads`, {
        body: { name, ...settings, ...kind },
      })
    },
  }),
  defineTool({
    name: 'discord_list_archived_threads',
    toolset: 'default',
    command: ['thread', 'list-archived'],
    title: 'List archived threads',
    description:
      'List archived threads of a channel, newest archived first. Private ones need the Manage Threads permission.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /channels/{channel_id}/threads/archived/public',
      'GET /channels/{channel_id}/threads/archived/private',
    ],
    input: {
      channel_id: snowflake('Channel'),
      private: z.boolean().optional().describe('List private instead of public threads'),
      before: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('Threads archived before this ISO 8601 time'),
      limit: z.int().min(2).max(100).optional().describe('Most threads to return, 2 to 100'),
    },
    run: (rest, { channel_id, private: isPrivate, ...query }) =>
      rest.request(
        'GET',
        `/channels/${channel_id}/threads/archived/${isPrivate ? 'private' : 'public'}`,
        { query },
      ),
  }),
  defineTool({
    name: 'discord_join_thread',
    toolset: 'default',
    command: ['thread', 'join'],
    title: 'Join a thread',
    description: 'Add the account to a thread, so it receives the thread messages.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/thread-members/@me'],
    input: { thread_id: snowflake('Thread') },
    run: (rest, { thread_id }) => rest.request('PUT', `/channels/${thread_id}/thread-members/@me`),
  }),
  defineTool({
    name: 'discord_get_pins',
    toolset: 'default',
    command: ['pin', 'list'],
    title: 'Get pinned messages',
    description:
      'Get the pinned messages of a channel, most recently pinned first, with has_more for paging.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/messages/pins'],
    input: {
      channel_id: snowflake('Channel'),
      before: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('Pins made before this ISO 8601 time: the pinned_at of the last pin seen'),
      limit: z
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe('Most pins to return, 1 to 50 (default 50)'),
    },
    run: (rest, { channel_id, ...query }) =>
      rest.request('GET', `/channels/${channel_id}/messages/pins`, { query }),
  }),
  defineTool({
    name: 'discord_pin_message',
    toolset: 'default',
    command: ['pin', 'add'],
    title: 'Pin a message',
    description: 'Pin a message in its channel. Needs the Pin Messages permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/messages/pins/{message_id}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, message_id, reason }) =>
      rest.request('PUT', `/channels/${channel_id}/messages/pins/${message_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_unpin_message',
    toolset: 'default',
    command: ['pin', 'remove'],
    title: 'Unpin a message',
    description: 'Unpin a message. Needs the Pin Messages permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /channels/{channel_id}/messages/pins/{message_id}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, message_id, reason }) =>
      rest.request('DELETE', `/channels/${channel_id}/messages/pins/${message_id}`, { reason }),
  }),
]
