import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

const BLOCKED = 2

const relationshipPath = (userId: string) => `/users/@me/relationships/${userId}`

const friendRequestNote = z
  .string()
  .max(120)
  .nullable()
  .optional()
  .describe('Message sent with the friend request, up to 120 characters')

export const userRelationshipTools = [
  defineTool({
    name: 'discord_list_relationships',
    toolset: 'user-relationships',
    command: ['friend', 'list'],
    title: 'List friends and requests',
    description:
      'List your friends, blocked users and pending friend requests. type is 1 for a friend, 2 blocked, 3 an incoming request, 4 an outgoing one and 5 implicit, a user Discord counts as an affinity of yours without any request. user_ignored says whether you ignore them, is_spam_request whether Discord flagged an incoming request as spam, and stranger_request whether it comes from someone with no mutual friend or small mutual guild.',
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
      note: friendRequestNote,
    },
    run: (rest, body) => rest.request('POST', '/users/@me/relationships', { body }),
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
    input: {
      user_id: snowflake('User'),
      note: friendRequestNote,
      confirm_stranger_request: z
        .boolean()
        .optional()
        .describe(
          'true to consent to accepting a stranger request, one from someone with no mutual friend or small mutual guild (stranger_request in discord_list_relationships)',
        ),
      from_friend_suggestion: z
        .boolean()
        .optional()
        .describe('true when the request comes from discord_list_friend_suggestions'),
    },
    run: (rest, { user_id, ...body }) => rest.request('PUT', relationshipPath(user_id), { body }),
  }),
  defineTool({
    name: 'discord_ignore_user',
    toolset: 'user-relationships',
    command: ['user', 'ignore'],
    title: 'Ignore a user',
    description:
      'Ignore a user, which is separate from blocking them. discord_list_relationships shows it as user_ignored; discord_unignore_user undoes it.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/relationships/{user_id}/ignore'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('PUT', `${relationshipPath(user_id)}/ignore`),
  }),
  defineTool({
    name: 'discord_unignore_user',
    toolset: 'user-relationships',
    command: ['user', 'unignore'],
    title: 'Stop ignoring a user',
    description: 'Stop ignoring a user.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['DELETE /users/@me/relationships/{user_id}/ignore'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('DELETE', `${relationshipPath(user_id)}/ignore`),
  }),
  defineTool({
    name: 'discord_list_mutual_friends',
    toolset: 'user-relationships',
    command: ['friend', 'mutual'],
    title: 'List mutual friends',
    description: 'List the friends you have in common with a user.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/{user_id}/relationships'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('GET', `/users/${user_id}/relationships`),
  }),
  defineTool({
    name: 'discord_list_friend_suggestions',
    toolset: 'user-relationships',
    command: ['friend', 'suggestions'],
    title: 'List friend suggestions',
    description:
      'List the people Discord suggests as friends, with the reasons it gives. discord_add_friend with from_friend_suggestion sends one a request.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /friend-suggestions'],
    input: {},
    run: (rest) => rest.request('GET', '/friend-suggestions'),
  }),
  defineTool({
    name: 'discord_dismiss_friend_suggestion',
    toolset: 'user-relationships',
    command: ['friend', 'dismiss-suggestion'],
    title: 'Dismiss a friend suggestion',
    description: 'Remove a user from your friend suggestions.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['DELETE /friend-suggestions/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('DELETE', `/friend-suggestions/${user_id}`),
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
