import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

const READ_STATE_TYPES = [
  'channel',
  'guild_event',
  'notification_center',
  'guild_home',
  'guild_onboarding_question',
  'message_requests',
] as const

const readStateTypeId = (type: (typeof READ_STATE_TYPES)[number]) => {
  switch (type) {
    case 'channel':
      return 0
    case 'guild_event':
      return 1
    case 'notification_center':
      return 2
    case 'guild_home':
      return 3
    case 'guild_onboarding_question':
      return 4
    case 'message_requests':
      return 5
  }
}

// This tool's own cap per request; Userdoccers names no limit for the bulk ack.
const BULK_ACK_SIZE = 100

const GuildChannelsSchema = z.array(
  z.looseObject({ id: z.string(), last_message_id: z.string().nullable().optional() }),
)

const lastViewed = z
  .int()
  .min(0)
  .optional()
  .describe(
    'The day the channel was last viewed, counted in days from the Discord epoch; the client sends it when it differs from the stored value',
  )

export const userReadStateTools = [
  defineTool({
    name: 'discord_mark_read',
    toolset: 'user-read-states',
    command: ['message', 'mark-read'],
    title: 'Mark a channel read',
    description:
      'Mark a channel or DM as read up to a message, usually its newest one. This clears its unread state and mentions on every device.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages/{message_id}/ack'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      last_viewed: lastViewed,
    },
    run: (rest, { channel_id, message_id, last_viewed }) =>
      rest.request('POST', `/channels/${channel_id}/messages/${message_id}/ack`, {
        body: { token: null, ...(last_viewed === undefined ? {} : { last_viewed }) },
      }),
  }),
  defineTool({
    name: 'discord_mark_unread',
    toolset: 'user-read-states',
    command: ['message', 'mark-unread'],
    title: 'Mark a channel unread',
    description:
      'Move the read position of a channel or DM back to a message, so the messages after it show as unread on every device, as marking a message unread in the client does.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages/{message_id}/ack'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message').describe(
        'The last message that stays read; later messages show as unread',
      ),
      mention_count: z
        .int()
        .min(0)
        .optional()
        .describe('Mentions after that message, to restore the mention badge'),
      last_viewed: lastViewed,
    },
    run: (rest, { channel_id, message_id, mention_count, last_viewed }) =>
      rest.request('POST', `/channels/${channel_id}/messages/${message_id}/ack`, {
        body: {
          token: null,
          manual: true,
          ...(mention_count === undefined ? {} : { mention_count }),
          ...(last_viewed === undefined ? {} : { last_viewed }),
        },
      }),
  }),
  defineTool({
    name: 'discord_mark_many_read',
    toolset: 'user-read-states',
    command: ['message', 'mark-many-read'],
    title: 'Mark many channels read',
    description:
      'Mark up to 100 channels, or guild and account features such as events, as read in one request. Each is marked read up to a message or other entity ID, which should not be older than what was already read.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /read-states/ack-bulk'],
    input: {
      read_states: z
        .array(
          z.object({
            channel_id: snowflake('Channel, guild or user').describe(
              'The channel, or for a feature its guild, or your user ID for notification_center and message_requests',
            ),
            message_id: snowflake('Message or entity').describe(
              'Mark read up to this message, or for a feature this entity, such as an event ID',
            ),
            type: z
              .enum(READ_STATE_TYPES)
              .optional()
              .describe('What is marked read (default channel)'),
          }),
        )
        .min(1)
        .max(BULK_ACK_SIZE)
        .describe('The channels and features to mark read'),
    },
    run: (rest, { read_states }) =>
      rest.request('POST', '/read-states/ack-bulk', {
        body: {
          read_states: read_states.map(({ type, ...readState }) => ({
            ...readState,
            ...(type === undefined ? {} : { read_state_type: readStateTypeId(type) }),
          })),
        },
      }),
  }),
  defineTool({
    name: 'discord_mark_guild_read',
    toolset: 'user-read-states',
    command: ['guild', 'mark-read'],
    title: 'Mark a guild read',
    description:
      'Mark every channel of a guild as read up to its newest message. Threads and guild features such as events are not marked.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['GET /guilds/{guild_id}/channels', 'POST /read-states/ack-bulk'],
    input: { guild_id: snowflake('Guild') },
    run: async (rest, { guild_id }) => {
      const channels = GuildChannelsSchema.parse(
        await rest.request('GET', `/guilds/${guild_id}/channels`),
      )
      const readStates = channels.flatMap(({ id, last_message_id }) =>
        last_message_id ? [{ channel_id: id, message_id: last_message_id }] : [],
      )
      for (let start = 0; start < readStates.length; start += BULK_ACK_SIZE) {
        await rest.request('POST', '/read-states/ack-bulk', {
          body: { read_states: readStates.slice(start, start + BULK_ACK_SIZE) },
        })
      }
      return { channels_marked_read: readStates.length }
    },
  }),
  defineTool({
    name: 'discord_mark_pins_read',
    toolset: 'user-read-states',
    command: ['pin', 'mark-read'],
    title: 'Mark pins read',
    description: 'Mark the pinned messages of a channel as seen.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /channels/{channel_id}/pins/ack'],
    input: { channel_id: snowflake('Channel') },
    run: (rest, { channel_id }) => rest.request('POST', `/channels/${channel_id}/pins/ack`),
  }),
  defineTool({
    name: 'discord_list_recent_mentions',
    toolset: 'user-read-states',
    command: ['mention', 'list'],
    title: 'List recent mentions',
    description:
      'List the messages from the past 7 days that mention you, newest first, as the inbox of the client shows them. Page with before.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/mentions'],
    input: {
      limit: z.int().min(1).max(100).optional().describe('Messages to return (default 25)'),
      before: snowflake('Message').optional().describe('Return mentions before this message ID'),
      guild_id: snowflake('Guild').optional().describe('Only mentions in this guild'),
      roles: z.boolean().optional().describe('false leaves out role mentions (default true)'),
      everyone: z
        .boolean()
        .optional()
        .describe('false leaves out @everyone and @here (default true)'),
    },
    run: (rest, query) => rest.request('GET', '/users/@me/mentions', { query }),
  }),
  defineTool({
    name: 'discord_remove_recent_mention',
    toolset: 'user-read-states',
    command: ['mention', 'remove'],
    title: 'Remove a recent mention',
    description:
      'Remove a message from your recent mentions, as the client does once you have seen it. The message itself stays.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['DELETE /users/@me/mentions/{message_id}'],
    input: { message_id: snowflake('Message') },
    run: (rest, { message_id }) => rest.request('DELETE', `/users/@me/mentions/${message_id}`),
  }),
]
