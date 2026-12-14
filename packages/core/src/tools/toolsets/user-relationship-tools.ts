import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

const BLOCKED = 2

const relationshipPath = (userId: string) => `/users/@me/relationships/${userId}`

export const userRelationshipTools = [
  defineTool({
    name: 'discord_list_relationships',
    toolset: 'user-relationships',
    command: ['friend', 'list'],
    title: 'List friends and requests',
    description:
      'List your friends, blocked users and pending friend requests. type is 1 for a friend, 2 blocked, 3 an incoming request, 4 an outgoing one and 5 implicit, a user Discord counts as an affinity of yours without any request.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/relationships'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/relationships'),
  }),
  defineTool({
    name: 'discord_send_friend_request',
    toolset: 'user-relationships',
    command: ['friend', 'request'],
    title: 'Send a friend request by username',
    description:
      'Send a friend request to a username. Sending many requests in a short time can get the account flagged.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /users/@me/relationships'],
    input: {
      username: z
        .string()
        .min(2)
        .max(32)
        .describe('Their unique username, such as wumpus, not their display name'),
    },
    run: (rest, { username }) =>
      rest.request('POST', '/users/@me/relationships', { body: { username } }),
  }),
  defineTool({
    name: 'discord_add_friend',
    toolset: 'user-relationships',
    command: ['friend', 'add'],
    title: 'Accept or send a friend request by ID',
    description: 'Accept the friend request from a user, or send one to them if there is none.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/relationships/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('PUT', relationshipPath(user_id), { body: {} }),
  }),
  defineTool({
    name: 'discord_block_user',
    toolset: 'user-relationships',
    command: ['user', 'block'],
    title: 'Block a user',
    description: 'Block a user. discord_remove_relationship unblocks them.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/relationships/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) =>
      rest.request('PUT', relationshipPath(user_id), { body: { type: BLOCKED } }),
  }),
  defineTool({
    name: 'discord_set_friend_nickname',
    toolset: 'user-relationships',
    command: ['friend', 'set-nickname'],
    title: 'Set a friend nickname',
    description: 'Set the nickname only you see for a friend, or clear it with null.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me/relationships/{user_id}'],
    input: {
      user_id: snowflake('User'),
      nickname: z
        .string()
        .min(1)
        .max(32)
        .nullable()
        .describe('Up to 32 characters; null clears it'),
    },
    run: (rest, { user_id, nickname }) =>
      rest.request('PATCH', relationshipPath(user_id), { body: { nickname } }),
  }),
  defineTool({
    name: 'discord_remove_relationship',
    toolset: 'user-relationships',
    command: ['friend', 'remove'],
    title: 'Unfriend, unblock or cancel a request',
    description:
      'Remove a friend, unblock a user, or cancel or decline a friend request, depending on the current relationship.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/relationships/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('DELETE', relationshipPath(user_id)),
  }),
]
