import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, dataUri, snowflake } from '../fields'

const guild = { guild_id: snowflake('Guild') }
const soundName = z.string().min(2).max(32)
const soundSettings = {
  volume: z.number().min(0).max(1).nullable().optional().describe('Volume from 0 to 1'),
  emoji_id: snowflake('Custom emoji')
    .nullable()
    .optional()
    .describe('Custom emoji shown with the sound; null removes it'),
  emoji_name: z
    .string()
    .max(32)
    .nullable()
    .optional()
    .describe('Unicode emoji shown with the sound'),
}

export const soundboardTools = [
  defineTool({
    name: 'discord_list_default_sounds',
    toolset: 'soundboard',
    command: ['sound', 'list-default'],
    title: 'List default soundboard sounds',
    description: 'List the soundboard sounds every user can play.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /soundboard-default-sounds'],
    input: {},
    run: (rest) => rest.request('GET', '/soundboard-default-sounds'),
  }),
  defineTool({
    name: 'discord_play_sound',
    toolset: 'soundboard',
    command: ['sound', 'play'],
    title: 'Play a soundboard sound',
    description:
      'Play a soundboard sound in the voice channel the account is connected to. A sound of another guild needs its guild ID and Nitro for user accounts.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/send-soundboard-sound'],
    input: {
      channel_id: snowflake('Voice channel'),
      sound_id: snowflake('Sound'),
      source_guild_id: snowflake('Guild of the sound')
        .optional()
        .describe('Guild ID (snowflake) of the sound, when it is from another guild'),
    },
    run: (rest, { channel_id, ...body }) =>
      rest.request('POST', `/channels/${channel_id}/send-soundboard-sound`, { body }),
  }),
  defineTool({
    name: 'discord_list_sounds',
    toolset: 'soundboard',
    command: ['sound', 'list'],
    title: 'List guild soundboard sounds',
    description: "List a guild's soundboard sounds, or get one when sound_id is given.",
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /guilds/{guild_id}/soundboard-sounds',
      'GET /guilds/{guild_id}/soundboard-sounds/{sound_id}',
    ],
    input: { ...guild, sound_id: snowflake('Sound').optional() },
    run: (rest, { guild_id, sound_id }) =>
      rest.request(
        'GET',
        sound_id === undefined
          ? `/guilds/${guild_id}/soundboard-sounds`
          : `/guilds/${guild_id}/soundboard-sounds/${sound_id}`,
      ),
  }),
  defineTool({
    name: 'discord_create_sound',
    toolset: 'soundboard',
    command: ['sound', 'create'],
    title: 'Upload a soundboard sound',
    description:
      'Add a sound to a guild soundboard, as an MP3 or Ogg data URI of at most 512 KB and 5.2 seconds. Needs Create Expressions.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/soundboard-sounds'],
    input: {
      ...guild,
      name: soundName,
      sound: dataUri(['audio/mpeg', 'audio/ogg'], 'The sound, such as data:audio/mpeg;base64,...'),
      ...soundSettings,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/soundboard-sounds`, { body, reason }),
  }),
  defineTool({
    name: 'discord_edit_sound',
    toolset: 'soundboard',
    command: ['sound', 'edit'],
    title: 'Edit a soundboard sound',
    description: "Change a guild sound's name, volume or emoji. Fields left out stay as they are.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/soundboard-sounds/{sound_id}'],
    input: {
      ...guild,
      sound_id: snowflake('Sound'),
      name: soundName.optional(),
      ...soundSettings,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, sound_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/soundboard-sounds/${sound_id}`, { body, reason }),
  }),
  defineTool({
    name: 'discord_delete_sound',
    toolset: 'soundboard',
    command: ['sound', 'delete'],
    title: 'Delete a soundboard sound',
    description: 'Remove a sound from a guild soundboard.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/soundboard-sounds/{sound_id}'],
    input: { ...guild, sound_id: snowflake('Sound'), reason: auditLogReason },
    run: (rest, { guild_id, sound_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/soundboard-sounds/${sound_id}`, { reason }),
  }),
]
