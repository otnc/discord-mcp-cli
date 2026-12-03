import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const GUILD_ONLY = 2
const ENTITY_TYPES = { stage: 1, voice: 2, external: 3 } as const

export const eventTools = [
  defineTool({
    name: 'discord_list_events',
    toolset: 'events',
    command: ['event', 'list'],
    title: 'List scheduled events',
    description: 'List the scheduled events of a guild with their interested user counts.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/scheduled-events'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('GET', `/guilds/${guild_id}/scheduled-events`, {
        query: { with_user_count: true },
      }),
  }),
  defineTool({
    name: 'discord_create_event',
    toolset: 'events',
    command: ['event', 'create'],
    title: 'Create a scheduled event',
    description:
      'Schedule a guild event in a stage or voice channel (give channel_id), or somewhere else (give location and end_time).',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/scheduled-events'],
    input: {
      guild_id: snowflake('Guild'),
      name: z.string().min(1).max(100),
      kind: z.enum(['stage', 'voice', 'external']),
      start_time: z.iso.datetime({ offset: true }).describe('ISO 8601 start time'),
      end_time: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 end time'),
      channel_id: snowflake('Channel').optional().describe('Stage or voice channel'),
      location: z.string().min(1).max(100).optional().describe('Where an external event happens'),
      description: z.string().max(1000).optional(),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, kind, start_time, end_time, location, reason, ...event }) => {
      if (kind === 'external' && (location === undefined || end_time === undefined)) {
        throw new Error('An external event needs location and end_time.')
      }
      if (kind !== 'external' && event.channel_id === undefined) {
        throw new Error(`A ${kind} event needs channel_id.`)
      }
      return rest.request('POST', `/guilds/${guild_id}/scheduled-events`, {
        body: {
          ...event,
          entity_type: ENTITY_TYPES[kind],
          privacy_level: GUILD_ONLY,
          scheduled_start_time: start_time,
          scheduled_end_time: end_time,
          entity_metadata: location === undefined ? undefined : { location },
        },
        reason,
      })
    },
  }),
  defineTool({
    name: 'discord_delete_event',
    toolset: 'events',
    command: ['event', 'delete'],
    title: 'Delete a scheduled event',
    description: 'Cancel and delete a scheduled event.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}'],
    input: { guild_id: snowflake('Guild'), event_id: snowflake('Event') },
    run: (rest, { guild_id, event_id }) =>
      rest.request('DELETE', `/guilds/${guild_id}/scheduled-events/${event_id}`),
  }),
]
