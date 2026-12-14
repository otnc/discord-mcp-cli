import { z } from 'zod'
import { defineTool } from '../define-tool'
import { imageDataUri, snowflake, USER_ONLY } from '../fields'

const houseId = (house: 'bravery' | 'brilliance' | 'balance') => {
  switch (house) {
    case 'bravery':
      return 1
    case 'brilliance':
      return 2
    case 'balance':
      return 3
  }
}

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
      with_mutual_friends: z.boolean().optional().describe('Also return the friends you share'),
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
      'Change your display name, avatar, banner, bio, pronouns or accent color. Fields left out stay as they are; null clears one.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me'],
    input: {
      global_name: z.string().min(1).max(32).nullable().optional().describe('Display name'),
      avatar: imageDataUri.nullable().optional().describe('Avatar; an animated one needs Nitro'),
      banner: imageDataUri.nullable().optional().describe('Profile banner, which needs Nitro'),
      bio: z.string().max(190).nullable().optional().describe('About me, up to 190 characters'),
      pronouns: z.string().max(40).nullable().optional().describe('Up to 40 characters'),
      accent_color: z
        .int()
        .min(0)
        .max(0xffffff)
        .nullable()
        .optional()
        .describe('Banner color as an RGB integer, such as 16711680 (0xff0000) for red'),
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
    input: {
      user_id: snowflake('User'),
      note: z.string().max(256).nullable().describe('Up to 256 characters; null clears it'),
    },
    run: (rest, { user_id, note }) =>
      rest.request('PUT', `/users/@me/notes/${user_id}`, { body: { note } }),
  }),
  defineTool({
    name: 'discord_join_hypesquad',
    toolset: 'user-profile',
    command: ['hypesquad', 'join'],
    title: 'Join a HypeSquad house',
    description:
      'Join a HypeSquad house, which shows its badge on your profile, replacing any other house.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /hypesquad/online'],
    input: {
      house: z.enum(['bravery', 'brilliance', 'balance']).describe('The house to join'),
    },
    run: (rest, { house }) =>
      rest.request('POST', '/hypesquad/online', {
        body: { house_id: houseId(house) },
      }),
  }),
  defineTool({
    name: 'discord_leave_hypesquad',
    toolset: 'user-profile',
    command: ['hypesquad', 'leave'],
    title: 'Leave HypeSquad',
    description: 'Leave your HypeSquad house and remove its badge.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['DELETE /hypesquad/online'],
    input: {},
    run: (rest) => rest.request('DELETE', '/hypesquad/online'),
  }),
]
