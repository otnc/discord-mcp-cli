import { z } from 'zod'
import { defineTool } from '../define-tool'
import { displayNameStyle, imageDataUri, profileTheme, snowflake, USER_ONLY } from '../fields'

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
      "Get a user's profile: bio, pronouns, connected accounts and mutual guilds. Works for users you share a guild with, friends, friend suggestions, people with a friend request to you and bots, and for someone who applied to join a guild you moderate with join_request_id.",
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/{user_id}/profile'],
    input: {
      user_id: snowflake('User'),
      guild_id: snowflake('Guild')
        .optional()
        .describe('Also return their member profile in this guild'),
      with_mutual_guilds: z
        .boolean()
        .optional()
        .describe('Return the guilds you share (default true)'),
      with_mutual_friends: z.boolean().optional().describe('Also return the friends you share'),
      with_mutual_friends_count: z
        .boolean()
        .optional()
        .describe('Also return how many friends you share'),
      connections_role_id: snowflake('Role')
        .optional()
        .describe('Linked role of guild_id whose app connection metadata to return for this user'),
      join_request_id: snowflake('Join request')
        .optional()
        .describe(
          'Join request of this user to a guild you moderate, which lets you see the profile',
        ),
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
      'Change your display name and its style, avatar, avatar decoration, nameplate, banner, bio, pronouns, colors or profile effect. Fields left out stay as they are; null clears one. Returns the changed user and profile.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me', 'PATCH /users/@me/profile'],
    input: {
      global_name: z.string().min(1).max(32).nullable().optional().describe('Display name'),
      avatar: imageDataUri.nullable().optional().describe('Avatar; an animated one needs Nitro'),
      avatar_description: z
        .string()
        .max(1024)
        .nullable()
        .optional()
        .describe('Description of the new avatar, kept with it in your recent avatars'),
      avatar_id: z
        .string()
        .min(1)
        .optional()
        .describe('ID of a recent avatar to use again, from discord_list_recent_avatars'),
      avatar_decoration_sku_id: snowflake('Avatar decoration SKU')
        .nullable()
        .optional()
        .describe('SKU ID of an owned avatar decoration; null removes it'),
      nameplate_sku_id: snowflake('Nameplate SKU')
        .nullable()
        .optional()
        .describe('SKU ID of an owned nameplate; null removes it'),
      ...displayNameStyle,
      banner: imageDataUri.nullable().optional().describe('Profile banner, which needs Nitro'),
      bio: z.string().max(190).nullable().optional().describe('About me, up to 190 characters'),
      pronouns: z.string().max(40).nullable().optional().describe('Up to 40 characters'),
      ...profileTheme,
    },
    run: async (rest, input) => {
      const { banner, bio, pronouns, accent_color, theme_colors, profile_effect_id, ...account } =
        input
      const profile = { banner, bio, pronouns, accent_color, theme_colors, profile_effect_id }
      const changes = (fields: object) => Object.values(fields).some((value) => value !== undefined)
      if (!changes(account) && !changes(profile)) {
        throw new Error('Give at least one field to change.')
      }
      // The client sends account fields and profile fields to separate routes.
      return {
        ...(changes(account)
          ? { user: await rest.request('PATCH', '/users/@me', { body: account }) }
          : {}),
        ...(changes(profile)
          ? { profile: await rest.request('PATCH', '/users/@me/profile', { body: profile }) }
          : {}),
      }
    },
  }),
  defineTool({
    name: 'discord_list_recent_avatars',
    toolset: 'user-profile',
    command: ['avatar', 'list'],
    title: 'List your recent avatars',
    description:
      'List your 6 most recent avatars, with the IDs that discord_edit_profile and discord_set_my_nickname take as avatar_id.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/avatars'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/avatars'),
  }),
  defineTool({
    name: 'discord_delete_recent_avatar',
    toolset: 'user-profile',
    command: ['avatar', 'delete'],
    title: 'Delete a recent avatar',
    description: 'Remove an avatar from your recent avatars.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/avatars/{avatar_id}'],
    input: {
      avatar_id: z.string().min(1).describe('Avatar ID from discord_list_recent_avatars'),
    },
    run: (rest, { avatar_id }) =>
      rest.request('DELETE', `/users/@me/avatars/${encodeURIComponent(avatar_id)}`),
  }),
  defineTool({
    name: 'discord_list_notes',
    toolset: 'user-profile',
    command: ['note', 'list'],
    title: 'List your notes on users',
    description: 'List every private note you keep, as an object from user ID to note.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/notes'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/notes'),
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
