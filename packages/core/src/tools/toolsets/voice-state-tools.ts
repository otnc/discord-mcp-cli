import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const voiceStatePath = (guildId: string, userId: string | undefined) =>
  `/guilds/${guildId}/voice-states/${userId ?? '@me'}`

export const voiceStateTools = [
  defineTool({
    name: 'discord_get_voice_state',
    toolset: 'voice-state',
    command: ['voice', 'get'],
    title: 'Get a voice state',
    description:
      'Get the voice channel a member is in, with their mute, deafen and stage state. Leave out user_id for your own.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: [
      'GET /guilds/{guild_id}/voice-states/@me',
      'GET /guilds/{guild_id}/voice-states/{user_id}',
    ],
    input: { guild_id: snowflake('Guild'), user_id: snowflake('User').optional() },
    run: (rest, { guild_id, user_id }) => rest.request('GET', voiceStatePath(guild_id, user_id)),
  }),
  defineTool({
    name: 'discord_edit_member_voice',
    toolset: 'voice-state',
    command: ['voice', 'edit-member'],
    title: 'Move, mute or disconnect a member in voice',
    description:
      'Move a member to another voice channel, disconnect them, or server mute or deafen them. Needs the Move Members, Mute Members or Deafen Members permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/members/{user_id}'],
    input: {
      guild_id: snowflake('Guild'),
      user_id: snowflake('User'),
      channel_id: snowflake('Channel').optional().describe('Voice channel to move the member to'),
      disconnect: z.boolean().optional().describe('Disconnect the member from voice'),
      mute: z.boolean().optional().describe('Server mute (true) or unmute (false) the member'),
      deaf: z.boolean().optional().describe('Server deafen (true) or undeafen (false) the member'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, user_id, channel_id, disconnect, reason, ...state }) => {
      if (channel_id !== undefined && disconnect) {
        throw new Error('Give either channel_id or disconnect, not both.')
      }
      if (channel_id === undefined && !disconnect && Object.keys(state).length === 0) {
        throw new Error('Give channel_id, disconnect, mute or deaf.')
      }
      return rest.request('PATCH', `/guilds/${guild_id}/members/${user_id}`, {
        body: { ...state, channel_id: disconnect ? null : channel_id },
        reason,
      })
    },
  }),
  defineTool({
    name: 'discord_edit_stage_voice_state',
    toolset: 'voice-state',
    command: ['voice', 'edit-stage'],
    title: 'Change a stage voice state',
    description:
      'On a stage, raise or lower your hand, or move a member between the speakers and the audience with suppress. Leave out user_id to change your own state.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: [
      'PATCH /guilds/{guild_id}/voice-states/@me',
      'PATCH /guilds/{guild_id}/voice-states/{user_id}',
    ],
    input: {
      guild_id: snowflake('Guild'),
      channel_id: snowflake('Channel').describe('Stage channel the member is in'),
      user_id: snowflake('User').optional(),
      suppress: z.boolean().optional().describe('true moves the member to the audience'),
      request_to_speak: z
        .boolean()
        .optional()
        .describe('Raise (true) or lower (false) your own hand'),
    },
    run: (rest, { guild_id, channel_id, user_id, suppress, request_to_speak }) => {
      if (user_id !== undefined && request_to_speak !== undefined) {
        throw new Error('request_to_speak works only for yourself; leave out user_id.')
      }
      const request_to_speak_timestamp =
        request_to_speak === undefined
          ? undefined
          : request_to_speak
            ? new Date().toISOString()
            : null
      return rest.request('PATCH', voiceStatePath(guild_id, user_id), {
        body: { channel_id, suppress, request_to_speak_timestamp },
      })
    },
  }),
  defineTool({
    name: 'discord_list_voice_regions',
    toolset: 'voice-state',
    command: ['voice', 'regions'],
    title: 'List voice regions',
    description:
      'List the voice regions a voice channel can use; with guild_id, those available to that guild, with the optimal one marked.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /voice/regions', 'GET /guilds/{guild_id}/regions'],
    input: { guild_id: snowflake('Guild').optional() },
    run: (rest, { guild_id }) =>
      rest.request(
        'GET',
        guild_id === undefined ? '/voice/regions' : `/guilds/${guild_id}/regions`,
      ),
  }),
]
