import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

const after = z
  .int()
  .min(0)
  .optional()
  .describe(
    'The cursor an earlier call returned: only what arrived since, oldest first. Omit it for the newest.',
  )
const limit = z.int().min(1).max(100).default(50).describe('How many to return, up to 100')

const STORE_NOTE =
  'Reads what discord-cli gateway, running for the same profile, has received; nothing is sent to Discord.'

export const inboxTools = [
  defineTool({
    name: 'discord_inbox_messages',
    toolset: 'inbox',
    command: ['inbox', 'messages'],
    title: 'Read received messages',
    description: `Read messages the account received while the Gateway daemon ran, with edits applied, oldest first. Set to_me for DMs, mentions and replies to the account. Pass the returned cursor as after to read only newer ones. ${STORE_NOTE}`,
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [],
    input: {
      channel_id: snowflake('Channel').optional(),
      guild_id: snowflake('Guild').optional(),
      to_me: z
        .boolean()
        .optional()
        .describe('Only DMs, mentions of the account and replies to it, written by others'),
      include_deleted: z.boolean().optional().describe('Include deleted messages, marked deleted'),
      after,
      limit,
    },
    run: async (_rest, input, context) =>
      context.gatewayStore().messages({
        channelId: input.channel_id,
        guildId: input.guild_id,
        toMe: input.to_me,
        includeDeleted: input.include_deleted,
        after: input.after,
        limit: input.limit,
      }),
  }),
  defineTool({
    name: 'discord_inbox_events',
    toolset: 'inbox',
    command: ['inbox', 'events'],
    title: 'Read received Gateway events',
    description: `Read Gateway events the account received, such as MESSAGE_REACTION_ADD, GUILD_MEMBER_ADD or INTERACTION_SUCCESS, oldest first. Presence, typing and READY events are not kept. ${STORE_NOTE}`,
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [],
    input: {
      types: z
        .array(z.string().regex(/^[A-Z0-9_]+$/))
        .optional()
        .describe('Event types to return, such as MESSAGE_REACTION_ADD'),
      guild_id: snowflake('Guild').optional(),
      channel_id: snowflake('Channel').optional(),
      after,
      limit,
    },
    run: async (_rest, input, context) =>
      context.gatewayStore().events({
        types: input.types,
        guildId: input.guild_id,
        channelId: input.channel_id,
        after: input.after,
        limit: input.limit,
      }),
  }),
  defineTool({
    name: 'discord_gateway_status',
    toolset: 'inbox',
    command: ['inbox', 'status'],
    title: 'Gateway daemon status',
    description: `Show whether the Gateway daemon is connected, since when, and as which user ID. A daemon silent for 90 seconds is reported as stopped. ${STORE_NOTE}`,
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [],
    input: {},
    run: async (_rest, _input, context) => context.gatewayStore().session(new Date()),
  }),
]
