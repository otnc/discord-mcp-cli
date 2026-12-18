import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake, USER_ONLY } from '../fields'

const joinRequest = { guild_id: snowflake('Guild'), request_id: snowflake('Join request') }

const MemberVerificationSchema = z.looseObject({
  version: z.string().nullable(),
  form_fields: z.array(z.looseObject({ label: z.string() })),
})

const myJoinRequestPath = (guildId: string) => `/guilds/${guildId}/requests/@me`

const inviteCode = z
  .string()
  .regex(/^[\w-]{1,64}$/)
  .optional()
  .describe(
    'Invite code, such as abc123 from discord.gg/abc123; give it when reading the form through an invite, as a guild that is not discoverable may refuse without one',
  )

export const joinRequestTools = [
  defineTool({
    name: 'discord_get_member_verification',
    toolset: 'join-requests',
    command: ['join-request', 'form'],
    title: 'Get the membership screening form',
    description:
      'Get the rules and questions a guild asks of people who join, if it has a form set up.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/member-verification'],
    input: {
      guild_id: snowflake('Guild'),
      invite_code: inviteCode,
      with_guild: z.boolean().optional().describe('Include the guild object in the result'),
    },
    run: (rest, { guild_id, invite_code, with_guild }) =>
      rest.request('GET', `/guilds/${guild_id}/member-verification`, {
        query: { invite_code, with_guild },
      }),
  }),
  defineTool({
    name: 'discord_edit_member_verification',
    toolset: 'join-requests',
    command: ['join-request', 'edit-form'],
    title: 'Edit the membership screening form',
    description:
      'Turn the membership screening form of a guild on or off, or change its description, rules and questions. Fields left out stay as they are. Returns the form. Needs Manage Guild.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/member-verification'],
    input: {
      guild_id: snowflake('Guild'),
      enabled: z.boolean().optional().describe('Whether people who join must fill in the form'),
      description: z
        .string()
        .max(300)
        .nullable()
        .optional()
        .describe('What the guild is about, shown on the form; null clears it'),
      form_fields: z
        .array(
          z.strictObject({
            field_type: z
              .enum(['TERMS', 'TEXT_INPUT', 'PARAGRAPH', 'MULTIPLE_CHOICE'])
              .describe(
                'TERMS: rules to agree to; TEXT_INPUT: a short answer; PARAGRAPH: a long answer; MULTIPLE_CHOICE: one of the choices',
              ),
            label: z.string().min(1).max(300).describe('The question, or the heading of the rules'),
            description: z.string().nullable().optional().describe('Text shown under the label'),
            required: z.boolean().describe('Whether it must be answered'),
            values: z
              .array(z.string().min(1).max(300))
              .min(1)
              .max(16)
              .optional()
              .describe('The rules, for TERMS'),
            choices: z
              .array(z.string().min(1).max(150))
              .min(1)
              .max(8)
              .optional()
              .describe('The answers to choose from, for MULTIPLE_CHOICE'),
            placeholder: z
              .string()
              .nullable()
              .optional()
              .describe('Hint shown in an empty answer box'),
          }),
        )
        .max(5)
        .optional()
        .describe('Every field of the form, replacing the current ones'),
      bulk_action: z
        .enum(['APPROVED', 'REJECTED'])
        .optional()
        .describe(
          'When turning the form off, approve (the default) or reject the join requests still waiting',
        ),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/member-verification`, { body, reason }),
  }),
  defineTool({
    name: 'discord_list_join_requests',
    toolset: 'join-requests',
    command: ['join-request', 'list'],
    title: 'List join requests',
    description:
      'List the join requests of a guild that approves members by hand, with their answers to the form. Needs the Kick Members permission.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/requests'],
    input: {
      guild_id: snowflake('Guild'),
      status: z
        .enum(['SUBMITTED', 'APPROVED', 'REJECTED'])
        .optional()
        .describe('Requests in this state; SUBMITTED (waiting) by default'),
      limit: z.int().min(1).max(100).optional().describe('Most requests to return, 1 to 100'),
      before: snowflake('Join request').optional().describe('List requests older than this one'),
      after: snowflake('Join request').optional().describe('List requests newer than this one'),
    },
    run: (rest, { guild_id, ...query }) =>
      rest.request('GET', `/guilds/${guild_id}/requests`, { query }),
  }),
  defineTool({
    name: 'discord_approve_join_request',
    toolset: 'join-requests',
    command: ['join-request', 'approve'],
    title: 'Approve a join request',
    description: 'Let the person who made a join request into the guild.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/requests/{request_id}'],
    input: joinRequest,
    run: (rest, { guild_id, request_id }) =>
      rest.request('PATCH', `/guilds/${guild_id}/requests/${request_id}`, {
        body: { action: 'APPROVED' },
      }),
  }),
  defineTool({
    name: 'discord_reject_join_request',
    toolset: 'join-requests',
    command: ['join-request', 'reject'],
    title: 'Reject a join request',
    description: 'Turn down a join request, with a reason the person can see.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/requests/{request_id}'],
    input: {
      ...joinRequest,
      rejection_reason: z.string().max(160).optional().describe('Shown to the person'),
    },
    run: (rest, { guild_id, request_id, rejection_reason }) =>
      rest.request('PATCH', `/guilds/${guild_id}/requests/${request_id}`, {
        body: { action: 'REJECTED', rejection_reason },
      }),
  }),
  defineTool({
    name: 'discord_submit_join_request',
    toolset: 'join-requests',
    command: ['join-request', 'submit'],
    title: 'Apply to join a guild',
    description:
      "Submit a guild's membership screening form: agree to its rules and answer its questions, in the order discord_get_member_verification lists them. A guild that only asks you to agree to the rules lets you in at once; one with questions approves you by hand.",
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['GET /guilds/{guild_id}/member-verification', 'PUT /guilds/{guild_id}/requests/@me'],
    input: {
      guild_id: snowflake('Guild'),
      invite_code: inviteCode,
      responses: z
        .array(z.union([z.boolean(), z.int().min(0), z.string().max(1000)]).nullable())
        .max(5)
        .describe(
          'One response per form field, in order: true to agree to the rules, the index of a multiple choice answer counting from 0, text for a question, or null to skip an optional field',
        ),
    },
    run: async (rest, { guild_id, invite_code, responses }) => {
      const form = MemberVerificationSchema.parse(
        await rest.request('GET', `/guilds/${guild_id}/member-verification`, {
          query: { invite_code },
        }),
      )
      if (responses.length !== form.form_fields.length) {
        throw new Error(
          `The form has ${form.form_fields.length} fields (${form.form_fields.map((field) => field.label).join('; ')}), so give ${form.form_fields.length} responses.`,
        )
      }
      return rest.request('PUT', myJoinRequestPath(guild_id), {
        body: {
          version: form.version,
          form_fields: form.form_fields.map((field, index) => ({
            ...field,
            response: responses[index],
          })),
        },
      })
    },
  }),
  defineTool({
    name: 'discord_get_my_join_request',
    toolset: 'join-requests',
    command: ['join-request', 'mine'],
    title: 'Get your join request',
    description: 'Get your active join request to a guild and its status.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/requests/@me'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', myJoinRequestPath(guild_id)),
  }),
  defineTool({
    name: 'discord_get_join_request_cooldown',
    toolset: 'join-requests',
    command: ['join-request', 'cooldown'],
    title: 'Get your join request cooldown',
    description: 'Get how many seconds you have to wait before you can apply to a guild again.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/requests/@me/cooldown'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `${myJoinRequestPath(guild_id)}/cooldown`),
  }),
  defineTool({
    name: 'discord_withdraw_join_request',
    toolset: 'join-requests',
    command: ['join-request', 'withdraw'],
    title: 'Withdraw or restart your join request',
    description:
      'Withdraw your join request to a guild, or start it over with restart: true. Withdrawing from a guild members can preview starts it over too.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/requests/@me', 'POST /guilds/{guild_id}/requests/@me'],
    input: {
      guild_id: snowflake('Guild'),
      restart: z.boolean().optional().describe('true starts the request over instead'),
    },
    run: (rest, { guild_id, restart }) =>
      rest.request(restart ? 'POST' : 'DELETE', myJoinRequestPath(guild_id)),
  }),
]
