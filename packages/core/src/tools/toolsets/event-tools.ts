import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, imageDataUri, snowflake, USER_ONLY } from '../fields'

const GUILD_ONLY = 2
const ENTITY_TYPES = { stage: 1, voice: 2, external: 3 } as const
const EVENT_STATUSES = { active: 2, completed: 3, canceled: 4 } as const

const FREQUENCIES = { yearly: 0, monthly: 1, weekly: 2, daily: 3 } as const
const WEEKDAYS = {
  monday: 0,
  tuesday: 1,
  wednesday: 2,
  thursday: 3,
  friday: 4,
  saturday: 5,
  sunday: 6,
} as const
const MONTHS = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
} as const

const keysOf = <T extends Record<string, unknown>>(values: T) =>
  z.enum(Object.keys(values) as [keyof T & string])

const recurrenceRule = z
  .strictObject({
    frequency: keysOf(FREQUENCIES),
    interval: z
      .int()
      .min(1)
      .optional()
      .describe('Every how many periods it repeats, such as 2 for every other week'),
    by_weekday: z.array(keysOf(WEEKDAYS)).max(7).optional(),
    by_n_weekday: z
      .array(z.strictObject({ n: z.int().min(1).max(5), day: keysOf(WEEKDAYS) }))
      .max(1)
      .optional()
      .describe('The nth weekday of the month, such as [{"n":1,"day":"monday"}]'),
    by_month: z.array(keysOf(MONTHS)).max(1).optional(),
    by_month_day: z.array(z.int().min(1).max(31)).max(1).optional(),
  })
  .describe(
    'How the event repeats, counted from its start time. Discord accepts only some rules: daily (optionally on a set of weekdays), weekly or every other week on one weekday, monthly on the nth weekday, or yearly on a month and day',
  )

type RecurrenceRule = z.infer<typeof recurrenceRule>

const recurrenceBody = (rule: RecurrenceRule, start: string) => ({
  start,
  frequency: FREQUENCIES[rule.frequency],
  interval: rule.interval,
  by_weekday: rule.by_weekday?.map((day) => WEEKDAYS[day]),
  by_n_weekday: rule.by_n_weekday?.map(({ n, day }) => ({ n, day: WEEKDAYS[day] })),
  by_month: rule.by_month?.map((month) => MONTHS[month]),
  by_month_day: rule.by_month_day,
})

const event = { guild_id: snowflake('Guild'), event_id: snowflake('Event') }
const exceptionChanges = {
  start_time: z.iso.datetime({ offset: true }).optional().describe('New ISO 8601 start time'),
  end_time: z.iso.datetime({ offset: true }).optional().describe('New ISO 8601 end time'),
  is_canceled: z.boolean().optional().describe('Cancel this occurrence'),
}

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
    name: 'discord_set_event_interest',
    toolset: 'events',
    command: ['event', 'interested'],
    title: 'Mark yourself interested in an event',
    description:
      'Mark yourself interested in a scheduled event, which notifies you when it starts, or take it back. For a recurring event this covers every occurrence.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: [
      'PUT /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/users/@me',
      'DELETE /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/users/@me',
    ],
    input: {
      ...event,
      interested: z.boolean().describe('true to mark yourself interested, false to take it back'),
    },
    run: (rest, { guild_id, event_id, interested }) =>
      rest.request(
        interested ? 'PUT' : 'DELETE',
        `/guilds/${guild_id}/scheduled-events/${event_id}/users/@me`,
      ),
  }),
  defineTool({
    name: 'discord_list_my_events',
    toolset: 'events',
    command: ['event', 'mine'],
    title: 'List the events you are interested in',
    description: 'List the scheduled events of a guild that you marked yourself interested in.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/scheduled-events'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) =>
      rest.request('GET', '/users/@me/scheduled-events', { query: { guild_ids: guild_id } }),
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
      kind: z
        .enum(['stage', 'voice', 'external'])
        .describe(
          'Where it happens: in a stage channel, a voice channel, or somewhere else, which needs location and end_time',
        ),
      start_time: z.iso.datetime({ offset: true }).describe('ISO 8601 start time'),
      end_time: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 end time'),
      channel_id: snowflake('Channel').optional().describe('Stage or voice channel'),
      location: z.string().min(1).max(100).optional().describe('Where an external event happens'),
      description: z.string().max(1000).optional().describe('Up to 1000 characters'),
      image: imageDataUri.optional().describe('Cover image'),
      recurrence_rule: recurrenceRule.optional(),
      reason: auditLogReason,
    },
    run: (
      rest,
      { guild_id, kind, start_time, end_time, location, recurrence_rule, reason, ...event },
    ) => {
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
          recurrence_rule: recurrence_rule && recurrenceBody(recurrence_rule, start_time),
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
  defineTool({
    name: 'discord_get_event',
    toolset: 'events',
    command: ['event', 'get'],
    title: 'Get a scheduled event',
    description: 'Get one scheduled event with its interested user count.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}'],
    input: event,
    run: (rest, { guild_id, event_id }) =>
      rest.request('GET', `/guilds/${guild_id}/scheduled-events/${event_id}`, {
        query: { with_user_count: true },
      }),
  }),
  defineTool({
    name: 'discord_edit_event',
    toolset: 'events',
    command: ['event', 'edit'],
    title: 'Edit a scheduled event',
    description:
      'Change a scheduled event, or start, end or cancel it with status. Fields left out stay as they are. Moving it to an external location needs location and end_time.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}'],
    input: {
      ...event,
      name: z.string().min(1).max(100).optional(),
      description: z
        .string()
        .max(1000)
        .nullable()
        .optional()
        .describe('Up to 1000 characters; null clears it'),
      start_time: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 start time'),
      end_time: z.iso.datetime({ offset: true }).optional().describe('ISO 8601 end time'),
      kind: z
        .enum(['stage', 'voice', 'external'])
        .optional()
        .describe(
          'Where it happens: in a stage channel, a voice channel, or somewhere else, which needs location and end_time',
        ),
      channel_id: snowflake('Channel')
        .nullable()
        .optional()
        .describe('Stage or voice channel ID (snowflake), or null for an external event'),
      location: z.string().min(1).max(100).optional().describe('Where an external event happens'),
      status: z
        .enum(['active', 'completed', 'canceled'])
        .optional()
        .describe('Start a scheduled event, end an active one, or cancel a scheduled one'),
      image: imageDataUri.nullable().optional().describe('Cover image; null removes it'),
      recurrence_rule: recurrenceRule
        .nullable()
        .optional()
        .describe('How the event repeats, which needs start_time; null makes it happen once'),
      reason: auditLogReason,
    },
    run: (
      rest,
      {
        guild_id,
        event_id,
        kind,
        start_time,
        end_time,
        location,
        status,
        recurrence_rule,
        reason,
        ...changes
      },
    ) => {
      if (recurrence_rule && start_time === undefined) {
        throw new Error('recurrence_rule needs start_time, which the rule counts from.')
      }
      return rest.request('PATCH', `/guilds/${guild_id}/scheduled-events/${event_id}`, {
        body: {
          ...changes,
          entity_type: kind === undefined ? undefined : ENTITY_TYPES[kind],
          scheduled_start_time: start_time,
          scheduled_end_time: end_time,
          entity_metadata: location === undefined ? undefined : { location },
          status: status === undefined ? undefined : EVENT_STATUSES[status],
          recurrence_rule:
            recurrence_rule && start_time !== undefined
              ? recurrenceBody(recurrence_rule, start_time)
              : recurrence_rule,
        },
        reason,
      })
    },
  }),
  defineTool({
    name: 'discord_list_event_users',
    toolset: 'events',
    command: ['event', 'users'],
    title: 'List interested users',
    description:
      'List the users interested in a scheduled event, or in one occurrence of a recurring event when exception_id is given, in pages before or after a user ID.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/users',
      'GET /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/{guild_scheduled_event_exception_id}/users',
    ],
    input: {
      ...event,
      exception_id: snowflake('Event exception').optional(),
      with_member: z.boolean().optional().describe('Include each guild member'),
      before: snowflake('User').optional(),
      after: snowflake('User').optional(),
      limit: z.int().min(1).max(100).optional().describe('At most 100'),
    },
    run: (rest, { guild_id, event_id, exception_id, ...query }) =>
      rest.request(
        'GET',
        `/guilds/${guild_id}/scheduled-events/${event_id}${exception_id === undefined ? '' : `/${exception_id}`}/users`,
        { query },
      ),
  }),
  defineTool({
    name: 'discord_count_event_users',
    toolset: 'events',
    command: ['event', 'count-users'],
    title: 'Count interested users',
    description:
      'Count the users interested in a scheduled event, and in the given occurrences of a recurring event.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/users/counts'],
    input: {
      ...event,
      exception_ids: z
        .array(snowflake('Event exception'))
        .optional()
        .describe('Also count the users interested in these occurrences of a recurring event'),
    },
    run: (rest, { guild_id, event_id, exception_ids }) =>
      rest.request('GET', `/guilds/${guild_id}/scheduled-events/${event_id}/users/counts`, {
        query: { guild_scheduled_event_exception_ids: exception_ids },
      }),
  }),
  defineTool({
    name: 'discord_create_event_exception',
    toolset: 'events',
    command: ['event', 'create-exception'],
    title: 'Change one occurrence of an event',
    description:
      'Move or cancel one occurrence of a recurring event, named by the start time it originally had.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/exceptions'],
    input: {
      ...event,
      original_start_time: z.iso
        .datetime({ offset: true })
        .describe('ISO 8601 start time the occurrence had in the recurrence'),
      ...exceptionChanges,
    },
    run: (rest, { guild_id, event_id, original_start_time, start_time, end_time, is_canceled }) =>
      rest.request('POST', `/guilds/${guild_id}/scheduled-events/${event_id}/exceptions`, {
        body: {
          original_scheduled_start_time: original_start_time,
          scheduled_start_time: start_time,
          scheduled_end_time: end_time,
          is_canceled,
        },
      }),
  }),
  defineTool({
    name: 'discord_edit_event_exception',
    toolset: 'events',
    command: ['event', 'edit-exception'],
    title: 'Edit a changed occurrence',
    description: 'Change how one occurrence of a recurring event differs from the recurrence.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'PATCH /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/exceptions/{exception_id}',
    ],
    input: { ...event, exception_id: snowflake('Event exception'), ...exceptionChanges },
    run: (rest, { guild_id, event_id, exception_id, start_time, end_time, is_canceled }) =>
      rest.request(
        'PATCH',
        `/guilds/${guild_id}/scheduled-events/${event_id}/exceptions/${exception_id}`,
        {
          body: {
            scheduled_start_time: start_time,
            scheduled_end_time: end_time,
            is_canceled,
          },
        },
      ),
  }),
  defineTool({
    name: 'discord_delete_event_exception',
    toolset: 'events',
    command: ['event', 'delete-exception'],
    title: 'Restore an occurrence',
    description:
      'Delete the change to one occurrence of a recurring event, so it follows the recurrence again.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'DELETE /guilds/{guild_id}/scheduled-events/{guild_scheduled_event_id}/exceptions/{exception_id}',
    ],
    input: { ...event, exception_id: snowflake('Event exception') },
    run: (rest, { guild_id, event_id, exception_id }) =>
      rest.request(
        'DELETE',
        `/guilds/${guild_id}/scheduled-events/${event_id}/exceptions/${exception_id}`,
      ),
  }),
]
