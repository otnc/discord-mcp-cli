import { fetchMessages, sendInParts } from '@djsk/discord-mcp-cli-core'
import { z } from 'zod'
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

export const messageTools = [
  defineTool({
    name: 'discord_get_messages',
    toolset: 'default',
    title: 'Get messages',
    description:
      'Get messages in a channel, newest first: the latest ones, or those before or after a message (up to 500, fetched in pages of 100), or up to 100 around a message. Use at most one of before, after and around. Without the Message Content intent, a bot sees empty content in messages that do not mention it.',
    profileTypes: BOT_OR_USER,
    access: 'read',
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
    title: 'Get a message',
    description: 'Get one message by channel and message ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: { channel_id: snowflake('Channel'), message_id: snowflake('Message') },
    run: (rest, { channel_id, message_id }) =>
      rest.request('GET', `/channels/${channel_id}/messages/${message_id}`),
  }),
  defineTool({
    name: 'discord_send_message',
    toolset: 'default',
    title: 'Send a message',
    description:
      'Send a message to a channel, thread or DM channel and return the sent messages. Give content, embeds or both. Content over 2000 characters is split into several messages at line breaks; a reply applies to the first and embeds go with the last.',
    profileTypes: BOT_OR_USER,
    access: 'write',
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
    title: 'Edit a message',
    description: 'Edit a message the account sent. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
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
    title: 'Delete a message',
    description:
      "Delete a message. Deleting someone else's message needs the Manage Messages permission.",
    profileTypes: BOT_OR_USER,
    access: 'destructive',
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
    title: 'Add a reaction',
    description: 'React to a message as the account.',
    profileTypes: BOT_OR_USER,
    access: 'write',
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
    title: 'Remove a reaction',
    description: "Remove the account's own reaction from a message.",
    profileTypes: BOT_OR_USER,
    access: 'write',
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
    title: 'Get reactions',
    description: 'List the users who reacted to a message with one emoji, up to 100 per call.',
    profileTypes: BOT_OR_USER,
    access: 'read',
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
