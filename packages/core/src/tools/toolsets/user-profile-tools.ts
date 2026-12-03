import { z } from 'zod'
import { defineTool } from '../define-tool'
import { imageDataUri, snowflake, USER_ONLY } from '../fields'

export const userProfileTools = [
  defineTool({
    name: 'discord_get_user_profile',
    toolset: 'user-profile',
    command: ['profile', 'get'],
    title: 'Get a user profile',
    description:
      "Get a user's profile: bio, pronouns, connected accounts and mutual guilds. Works for users you share a guild with, friends and bots.",
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/{user_id}/profile'],
    input: {
      user_id: snowflake('User'),
      guild_id: snowflake('Guild')
        .optional()
        .describe('Also return their member profile in this guild'),
      with_mutual_friends: z.boolean().optional(),
    },
    run: (rest, { user_id, ...query }) =>
      rest.request('GET', `/users/${user_id}/profile`, { query }),
  }),
  defineTool({
    name: 'discord_edit_profile',
    toolset: 'user-profile',
    command: ['profile', 'edit'],
    title: 'Edit your profile',
    description:
      'Change your display name, avatar, bio, pronouns or accent color. Fields left out stay as they are; null clears one.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me'],
    input: {
      global_name: z.string().min(1).max(32).nullable().optional().describe('Display name'),
      avatar: imageDataUri.nullable().optional(),
      bio: z.string().max(190).nullable().optional(),
      pronouns: z.string().max(40).nullable().optional(),
      accent_color: z.int().min(0).max(0xffffff).nullable().optional(),
    },
    run: (rest, body) => {
      if (Object.keys(body).length === 0) {
        throw new Error('Give at least one field to change.')
      }
      return rest.request('PATCH', '/users/@me', { body })
    },
  }),
  defineTool({
    name: 'discord_get_note',
    toolset: 'user-profile',
    command: ['note', 'get'],
    title: 'Get your note on a user',
    description: 'Get the private note you keep on a user.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/notes/{user_id}'],
    input: { user_id: snowflake('User') },
    run: (rest, { user_id }) => rest.request('GET', `/users/@me/notes/${user_id}`),
  }),
  defineTool({
    name: 'discord_set_note',
    toolset: 'user-profile',
    command: ['note', 'set'],
    title: 'Set your note on a user',
    description: 'Set the private note you keep on a user, or clear it with null.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/notes/{user_id}'],
    input: { user_id: snowflake('User'), note: z.string().max(256).nullable() },
    run: (rest, { user_id, note }) =>
      rest.request('PUT', `/users/@me/notes/${user_id}`, { body: { note } }),
  }),
]
