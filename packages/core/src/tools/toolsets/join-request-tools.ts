import { z } from 'zod'
import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

const joinRequest = { guild_id: snowflake('Guild'), request_id: snowflake('Join request') }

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
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/member-verification`),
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
]
