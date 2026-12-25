import { z } from 'zod'
import { fetchMessages } from '../../message/fetch-messages'
import { attachmentUploads, messageFiles } from '../../message/message-files'
import { searchMessages } from '../../message/search-messages'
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
import {
  attachmentIdsOf,
  editedAttachments,
  keepAttachments,
  updateAttachments,
} from '../message-attachments'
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
import { idList, searchFilters, searchHas, searchQuery } from '../search-filters'

/** The `message_reference` type of a forwarded message. */
const FORWARD_REFERENCE = 1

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
      channel_ids: idList('Channel', 500).describe('Only messages in these channels or threads'),
      include_nsfw: z.boolean().optional().describe('Include age-restricted channels'),
      ...searchFilters,
      has: searchHas
        .max(18)
        .optional()
        .describe('Only messages that have all of these, at most 18'),
    },
    run: (rest, { guild_id, channel_ids, include_nsfw, ...filters }) =>
      searchMessages(
        rest,
        { guildId: guild_id },
        {
          ...searchQuery(filters),
          channel_id: channel_ids,
          include_nsfw,
        },
      ),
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
      'Send a message to a channel, thread or DM channel and return the sent messages. Give content, embeds, files, components, a poll, stickers or any of them. Content over 2000 characters is split into several messages at line breaks; a reply applies to the first, flags and tts to every one, and embeds, files, components, the poll and stickers go with the last.',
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
      files: messageFiles,
      components: messageComponents,
      poll: messagePoll,
      sticker_ids: stickerIds,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'SUPPRESS_NOTIFICATIONS', 'IS_COMPONENTS_V2']),
      tts,
      ...messageNonce,
      shared_client_theme: sharedClientTheme,
    },
    run: (
      rest,
      {
        channel_id,
        content,
        embeds,
        reply_to,
        files,
        components,
        poll,
        sticker_ids,
        flags,
        tts,
        nonce,
        enforce_nonce,
        shared_client_theme,
        allowed_mentions,
      },
    ) => {
      if (nonce !== undefined && content !== undefined && content.length > 2000) {
        throw new Error(
          'nonce needs content that fits in one message: the parts of a split message would share it.',
        )
      }
      const upload = files && attachmentUploads(files)
      return sendInParts(
        (body, isLast) =>
          rest.request('POST', `/channels/${channel_id}/messages`, {
            body,
            files: isLast ? upload?.uploads : undefined,
          }),
        {
          content,
          every: { flags: flagBits(flags), tts, allowed_mentions },
          first: {
            ...(reply_to === undefined
              ? {}
              : { message_reference: { message_id: reply_to, fail_if_not_exists: false } }),
            nonce,
            enforce_nonce,
            shared_client_theme,
          },
          last: { embeds, attachments: upload?.attachments, components, poll, sticker_ids },
        },
      )
    },
  }),
  defineTool({
    name: 'discord_forward_message',
    toolset: 'default',
    command: ['message', 'forward'],
    title: 'Forward a message',
    description:
      'Forward a message to another channel, thread or DM channel, with its attachments, embeds and a link to the original, and return the new message. The account must be able to read the source channel.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages'],
    input: {
      channel_id: snowflake('Channel to forward the message to'),
      source_channel_id: snowflake('Channel the message is in'),
      message_id: snowflake('Message'),
      ...messageNonce,
    },
    run: (rest, { channel_id, source_channel_id, message_id, nonce, enforce_nonce }) =>
      rest.request('POST', `/channels/${channel_id}/messages`, {
        body: {
          message_reference: { type: FORWARD_REFERENCE, channel_id: source_channel_id, message_id },
          nonce,
          enforce_nonce,
        },
      }),
  }),
  defineTool({
    name: 'discord_edit_message',
    toolset: 'default',
    command: ['message', 'edit'],
    title: 'Edit a message',
    description:
      'Edit a message the account sent: its content, embeds, components and flags, which attachments stay and their alt text or spoiler, and new files to add. Fields left out stay as they are.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'PATCH /channels/{channel_id}/messages/{message_id}',
      'GET /channels/{channel_id}/messages/{message_id}',
    ],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      ...messageContent,
      components: messageComponents,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'IS_COMPONENTS_V2']),
      keep_attachments: keepAttachments,
      update_attachments: updateAttachments,
      files: messageFiles.describe('Files to add to the message'),
    },
    run: async (
      rest,
      { channel_id, message_id, flags, keep_attachments, update_attachments, files, ...body },
    ) => {
      const path = `/channels/${channel_id}/messages/${message_id}`
      const { attachments, uploads } = await editedAttachments(
        { keep: keep_attachments, changes: update_attachments, files },
        async () => attachmentIdsOf(await rest.request('GET', path)),
      )
      return rest.request('PATCH', path, {
        body: { ...body, flags: flagBits(flags), attachments },
        files: uploads,
      })
    },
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
      type: z
        .enum(['normal', 'burst'])
        .optional()
        .describe(
          'normal reactions (the default) or burst, which are super reactions and need a user account with Nitro',
        ),
    },
    run: (rest, { channel_id, message_id, emoji, type }) =>
      rest.request('PUT', `${reactionPath(channel_id, message_id, emoji)}/@me`, {
        query: { type: type && (type === 'burst' ? 1 : 0) },
      }),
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
      type: z
        .enum(['normal', 'burst'])
        .optional()
        .describe('normal reactions (the default) or burst, which are super reactions'),
    },
    run: (rest, { channel_id, message_id, emoji, type, ...query }) =>
      rest.request('GET', reactionPath(channel_id, message_id, emoji), {
        query: { ...query, type: type && (type === 'burst' ? 1 : 0) },
      }),
  }),
]
