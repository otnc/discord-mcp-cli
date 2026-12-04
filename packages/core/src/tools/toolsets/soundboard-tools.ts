import { defineTool } from '../define-tool'
import { BOT_OR_USER, snowflake } from '../fields'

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
]
