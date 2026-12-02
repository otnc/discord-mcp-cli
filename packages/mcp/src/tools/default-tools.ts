import { fetchMessages, sendInParts } from '@djsk/discord-mcp-cli-core'
import { z } from 'zod'
import { defineTool } from './define-tool'

const snowflake = (what: string) =>
  z
    .string()
    .regex(/^\d{17,20}$/)
    .describe(`${what} ID (snowflake)`)

const BOT_OR_USER = ['bot', 'user'] as const

/** Longer content is sent as several messages; this caps one call at 10 of them. */
const MAX_SPLIT_CONTENT = 20_000

const messageContent = {
  content: z.string().max(2000).optional().describe('Message text, up to 2000 characters'),
  embeds: z
    .array(z.record(z.string(), z.unknown()))
    .max(10)
    .optional()
    .describe('Embed objects as defined by the Discord API'),
}

const splitContent = z
  .string()
  .max(MAX_SPLIT_CONTENT)
  .optional()
  .describe(
    `Message text, up to ${MAX_SPLIT_CONTENT} characters; over 2000 it is sent as several messages`,
  )

export const defaultTools = [
  defineTool({
    name: 'discord_get_current_user',
    toolset: 'default',
    title: 'Get the current user',
    description: 'Get the bot or user account that the profile is signed in as.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: {},
    run: (rest) => rest.request('GET', '/users/@me'),
  }),
  defineTool({
    name: 'discord_list_guilds',
    toolset: 'default',
    title: 'List guilds',
    description: 'List the guilds (servers) the account is a member of, up to 200 per call.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: {
      after: snowflake('Guild').optional().describe('Return guilds after this guild ID'),
      limit: z.int().min(1).max(200).optional(),
    },
    run: (rest, { after, limit }) =>
      rest.request('GET', '/users/@me/guilds', { query: { after, limit, with_counts: true } }),
  }),
  defineTool({
    name: 'discord_get_guild',
    toolset: 'default',
    title: 'Get a guild',
    description: 'Get a guild, with approximate member and presence counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('GET', `/guilds/${guild_id}`, { query: { with_counts: true } }),
  }),
  defineTool({
    name: 'discord_list_channels',
    toolset: 'default',
    title: 'List channels',
    description: 'List the channels of a guild. Threads are not included.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/channels`),
  }),
  defineTool({
    name: 'discord_get_channel',
    toolset: 'default',
    title: 'Get a channel',
    description: 'Get a channel or thread by ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) => rest.request('GET', `/channels/${channel_id}`),
  }),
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
      reason: z.string().max(512).optional().describe('Reason for the guild audit log'),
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
      emoji: z.string().min(1).describe('A Unicode emoji such as 👍, or a custom emoji as name:id'),
    },
    run: (rest, { channel_id, message_id, emoji }) =>
      rest.request(
        'PUT',
        `/channels/${channel_id}/messages/${message_id}/reactions/${encodeURIComponent(emoji)}/@me`,
      ),
  }),
  defineTool({
    name: 'discord_execute_webhook',
    toolset: 'default',
    title: 'Send a message through the webhook',
    description:
      'Send a message through the webhook of the profile and return the sent messages. Content over 2000 characters is split into several messages; embeds go with the last.',
    profileTypes: ['webhook'],
    access: 'write',
    input: {
      ...messageContent,
      content: splitContent,
      username: z.string().min(1).max(80).optional().describe('Override the webhook name'),
      avatar_url: z.url().optional().describe('Override the webhook avatar'),
      thread_id: snowflake('Thread')
        .optional()
        .describe('Send to this thread of the webhook channel'),
    },
    run: (rest, { thread_id, content, embeds, ...every }) =>
      sendInParts((body) => rest.request('POST', '', { query: { wait: true, thread_id }, body }), {
        content,
        every,
        last: { embeds },
      }),
  }),
]
