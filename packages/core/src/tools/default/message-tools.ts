import { z } from 'zod'
import { fetchMessages } from '../../message/fetch-messages'
import { searchGuildMessages } from '../../message/search-guild-messages'
import { sendInParts } from '../../message/send-in-parts'
import { defineTool } from '../define-tool'
import {
  auditLogReason,
  BOT_OR_USER,
  messageContent,
  reactionEmoji,
  reactionPath,
  snowflake,
  splitContent,
} from '../fields'

const SEARCH_HAS = [
  'image',
  'sound',
  'video',
  'file',
  'sticker',
  'embed',
  'link',
  'poll',
  'snapshot',
] as const

const idList = (what: string, max: number) => z.array(snowflake(what)).min(1).max(max).optional()

export const messageTools = [
  defineTool({
    name: 'discord_search_messages',
    toolset: 'default',
    command: ['message', 'search'],
    title: 'Search messages',
    description:
      "Search a guild's messages by text, author, channel, mentions or attachments, newest first unless sorted by relevance. Returns total_results and up to 25 messages per call; page with offset. A bot needs the Message Content intent to search by content.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/messages/search'],
    input: {
      guild_id: snowflake('Guild'),
      content: z.string().min(1).max(1024).optional().describe('Words to find'),
      author_ids: idList('User', 100).describe('Only messages by these users'),
      channel_ids: idList('Channel', 500).describe('Only messages in these channels or threads'),
      mentions: idList('User', 100).describe('Only messages that mention these users'),
      has: z
        .array(z.enum(SEARCH_HAS))
        .min(1)
        .optional()
        .describe('Only messages that have all of these'),
      pinned: z.boolean().optional(),
      before: snowflake('Message').optional().describe('Only messages before this message ID'),
      after: snowflake('Message').optional().describe('Only messages after this message ID'),
      sort_by: z.enum(['timestamp', 'relevance']).optional().describe('Default timestamp'),
      sort_order: z
        .enum(['desc', 'asc'])
        .optional()
        .describe('Default desc; ignored for relevance'),
      limit: z.int().min(1).max(25).optional().describe('Messages per call (default 25)'),
      offset: z.int().min(0).max(9975).optional().describe('Skip this many results'),
      include_nsfw: z.boolean().optional().describe('Include age-restricted channels'),
    },
    run: (rest, { guild_id, author_ids, channel_ids, before, after, ...query }) =>
      searchGuildMessages(rest, guild_id, {
        ...query,
        author_id: author_ids,
        channel_id: channel_ids,
        max_id: before,
        min_id: after,
      }),
  }),
  defineTool({
    name: 'discord_get_messages',
    toolset: 'default',
    command: ['message', 'list'],
    title: 'Get messages',
    description:
      'Get messages in a channel, newest first: the latest ones, or those before or after a message (up to 500, fetched in pages of 100), or up to 100 around a message. Use at most one of before, after and around. Without the Message Content intent, a bot sees empty content in messages that do not mention it.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/messages'],
    input: {
      channel_id: snowflake('Channel'),
      limit: z
        .int()
        .min(1)
        .max(500)
        .optional()
        .describe('Number of messages, 1 to 500, or 1 to 100 with around (default 50)'),
      before: snowflake('Message').optional().describe('Get messages before this message ID'),
      after: snowflake('Message').optional().describe('Get messages after this message ID'),
      around: snowflake('Message').optional().describe('Get messages around this message ID'),
    },
    run: (rest, { channel_id, ...options }) => fetchMessages(rest, channel_id, options),
  }),
  defineTool({
    name: 'discord_get_message',
    toolset: 'default',
    command: ['message', 'get'],
    title: 'Get a message',
    description: 'Get one message by channel and message ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/messages/{message_id}'],
    input: { channel_id: snowflake('Channel'), message_id: snowflake('Message') },
    run: (rest, { channel_id, message_id }) =>
      rest.request('GET', `/channels/${channel_id}/messages/${message_id}`),
  }),
  defineTool({
    name: 'discord_send_message',
    toolset: 'default',
    command: ['message', 'send'],
    title: 'Send a message',
    description:
      'Send a message to a channel, thread or DM channel and return the sent messages. Give content, embeds or both. Content over 2000 characters is split into several messages at line breaks; a reply applies to the first and embeds go with the last.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages'],
    input: {
      channel_id: snowflake('Channel'),
      ...messageContent,
      content: splitContent,
      reply_to: snowflake('Message')
        .optional()
        .describe('Reply to this message in the same channel'),
    },
    run: (rest, { channel_id, content, embeds, reply_to }) =>
      sendInParts((body) => rest.request('POST', `/channels/${channel_id}/messages`, { body }), {
        content,
        first:
          reply_to === undefined
            ? {}
            : { message_reference: { message_id: reply_to, fail_if_not_exists: false } },
        last: { embeds },
      }),
  }),
  defineTool({
    name: 'discord_edit_message',
    toolset: 'default',
    command: ['message', 'edit'],
    title: 'Edit a message',
    description: 'Edit a message the account sent. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /channels/{channel_id}/messages/{message_id}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      ...messageContent,
    },
    run: (rest, { channel_id, message_id, content, embeds }) =>
      rest.request('PATCH', `/channels/${channel_id}/messages/${message_id}`, {
        body: { content, embeds },
      }),
  }),
  defineTool({
    name: 'discord_delete_message',
    toolset: 'default',
    command: ['message', 'delete'],
    title: 'Delete a message',
    description:
      "Delete a message. Deleting someone else's message needs the Manage Messages permission.",
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /channels/{channel_id}/messages/{message_id}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, message_id, reason }) =>
      rest.request('DELETE', `/channels/${channel_id}/messages/${message_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_add_reaction',
    toolset: 'default',
    command: ['reaction', 'add'],
    title: 'Add a reaction',
    description: 'React to a message as the account.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/messages/{message_id}/reactions/{emoji_name}/@me'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      emoji: reactionEmoji,
    },
    run: (rest, { channel_id, message_id, emoji }) =>
      rest.request('PUT', `${reactionPath(channel_id, message_id, emoji)}/@me`),
  }),
  defineTool({
    name: 'discord_remove_reaction',
    toolset: 'default',
    command: ['reaction', 'remove'],
    title: 'Remove a reaction',
    description: "Remove the account's own reaction from a message.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji_name}/@me'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      emoji: reactionEmoji,
    },
    run: (rest, { channel_id, message_id, emoji }) =>
      rest.request('DELETE', `${reactionPath(channel_id, message_id, emoji)}/@me`),
  }),
  defineTool({
    name: 'discord_get_reactions',
    toolset: 'default',
    command: ['reaction', 'list'],
    title: 'Get reactions',
    description: 'List the users who reacted to a message with one emoji, up to 100 per call.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/messages/{message_id}/reactions/{emoji_name}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      emoji: reactionEmoji,
      after: snowflake('User').optional().describe('Return users after this user ID'),
      limit: z.int().min(1).max(100).optional().describe('Number of users (default 25)'),
    },
    run: (rest, { channel_id, message_id, emoji, ...query }) =>
      rest.request('GET', reactionPath(channel_id, message_id, emoji), { query }),
  }),
]
