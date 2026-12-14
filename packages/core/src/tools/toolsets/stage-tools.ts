import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const GUILD_ONLY = 2
const stage = { channel_id: snowflake('Stage channel') }
const topic = z.string().min(1).max(120).describe('What the stage is about')

export const stageTools = [
  defineTool({
    name: 'discord_start_stage',
    toolset: 'stage',
    command: ['stage', 'start'],
    title: 'Start a stage',
    description:
      'Open a live stage in a stage channel. send_start_notification pings the guild, which needs Mention Everyone. Needs Manage Channels, Mute Members and Move Members.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /stage-instances'],
    input: {
      ...stage,
      topic,
      event_id: snowflake('Scheduled event')
        .optional()
        .describe('Scheduled event ID (snowflake) the stage belongs to'),
      send_start_notification: z
        .boolean()
        .optional()
        .describe('Notify the members of the guild that the stage started; needs Mention Everyone'),
      reason: auditLogReason,
    },
    run: (rest, { event_id, reason, ...body }) =>
      rest.request('POST', '/stage-instances', {
        body: { ...body, privacy_level: GUILD_ONLY, guild_scheduled_event_id: event_id },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_get_stage',
    toolset: 'stage',
    command: ['stage', 'get'],
    title: 'Get a stage',
    description: 'Get the live stage of a stage channel, failing when none is open.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /stage-instances/{channel_id}'],
    input: stage,
    run: (rest, { channel_id }) => rest.request('GET', `/stage-instances/${channel_id}`),
  }),
  defineTool({
    name: 'discord_edit_stage',
    toolset: 'stage',
    command: ['stage', 'edit'],
    title: 'Change a stage topic',
    description: 'Change the topic of a live stage.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /stage-instances/{channel_id}'],
    input: { ...stage, topic, reason: auditLogReason },
    run: (rest, { channel_id, topic, reason }) =>
      rest.request('PATCH', `/stage-instances/${channel_id}`, { body: { topic }, reason }),
  }),
  defineTool({
    name: 'discord_end_stage',
    toolset: 'stage',
    command: ['stage', 'end'],
    title: 'End a stage',
    description: 'Close the live stage of a stage channel, moving speakers back to the audience.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['DELETE /stage-instances/{channel_id}'],
    input: { ...stage, reason: auditLogReason },
    run: (rest, { channel_id, reason }) =>
      rest.request('DELETE', `/stage-instances/${channel_id}`, { reason }),
  }),
]
