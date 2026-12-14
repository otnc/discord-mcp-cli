import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, reactionEmoji, reactionPath, snowflake, USER_ONLY } from '../fields'

const message = { channel_id: snowflake('Channel'), message_id: snowflake('Message') }

export const messageExtraTools = [
  defineTool({
    name: 'discord_trigger_typing',
    toolset: 'message-extras',
    command: ['channel', 'typing'],
    title: 'Show typing',
    description:
      'Show the account as typing in a channel for about 10 seconds, or until it sends a message.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/typing'],
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) => rest.request('POST', `/channels/${channel_id}/typing`),
  }),
  defineTool({
    name: 'discord_crosspost_message',
    toolset: 'message-extras',
    command: ['message', 'crosspost'],
    title: 'Publish a message',
    description:
      'Publish a message in an announcement channel to the channels that follow it. Needs Manage Messages for messages of others.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages/{message_id}/crosspost'],
    input: message,
    run: (rest, { channel_id, message_id }) =>
      rest.request('POST', `/channels/${channel_id}/messages/${message_id}/crosspost`),
  }),
  defineTool({
    name: 'discord_clear_reactions',
    toolset: 'message-extras',
    command: ['reaction', 'clear'],
    title: 'Clear reactions',
    description:
      'Remove every reaction from a message, or every reaction with one emoji when emoji is given. Needs Manage Messages.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: [
      'DELETE /channels/{channel_id}/messages/{message_id}/reactions',
      'DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji_name}',
    ],
    input: { ...message, emoji: reactionEmoji.optional() },
    run: (rest, { channel_id, message_id, emoji }) =>
      rest.request(
        'DELETE',
        emoji === undefined
          ? `/channels/${channel_id}/messages/${message_id}/reactions`
          : reactionPath(channel_id, message_id, emoji),
      ),
  }),
  defineTool({
    name: 'discord_remove_user_reaction',
    toolset: 'message-extras',
    command: ['reaction', 'remove-user'],
    title: "Remove someone's reaction",
    description: "Remove another user's reaction from a message. Needs Manage Messages.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'DELETE /channels/{channel_id}/messages/{message_id}/reactions/{emoji_name}/{user_id}',
    ],
    input: { ...message, emoji: reactionEmoji, user_id: snowflake('User') },
    run: (rest, { channel_id, message_id, emoji, user_id }) =>
      rest.request('DELETE', `${reactionPath(channel_id, message_id, emoji)}/${user_id}`),
  }),
  defineTool({
    name: 'discord_get_poll_voters',
    toolset: 'message-extras',
    command: ['poll', 'voters'],
    title: 'Get poll voters',
    description:
      'List the users who voted for one answer of a poll, in pages after a user ID. Answer IDs count from 1 in the order of the answers.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/polls/{message_id}/answers/{answer_id}'],
    input: {
      ...message,
      answer_id: z.int().min(1).describe('The answer, counting from 1'),
      after: snowflake('User').optional().describe('Return voters after this user ID'),
      limit: z.int().min(1).max(100).optional().describe('At most 100'),
    },
    run: (rest, { channel_id, message_id, answer_id, ...query }) =>
      rest.request('GET', `/channels/${channel_id}/polls/${message_id}/answers/${answer_id}`, {
        query,
      }),
  }),
  defineTool({
    name: 'discord_vote_poll',
    toolset: 'message-extras',
    command: ['poll', 'vote'],
    title: 'Vote in a poll',
    description:
      'Vote for answers of a poll, replacing your earlier vote, or take your vote back with an empty list. Answer IDs count from 1 in the order of the answers.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /channels/{channel_id}/polls/{message_id}/answers/@me'],
    input: {
      ...message,
      answer_ids: z
        .array(z.int().min(1))
        .max(10)
        .describe(
          'The answers to vote for, counting from 1; more than one only when the poll allows it, and [] removes your vote',
        ),
    },
    run: (rest, { channel_id, message_id, answer_ids }) =>
      rest.request('PUT', `/channels/${channel_id}/polls/${message_id}/answers/@me`, {
        body: { answer_ids },
      }),
  }),
  defineTool({
    name: 'discord_end_poll',
    toolset: 'message-extras',
    command: ['poll', 'end'],
    title: 'End a poll',
    description: 'End a poll the account created now, before its duration runs out.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/polls/{message_id}/expire'],
    input: message,
    run: (rest, { channel_id, message_id }) =>
      rest.request('POST', `/channels/${channel_id}/polls/${message_id}/expire`),
  }),
]
