import { z } from 'zod'
import { dataUriToFile } from '../../data-uri/data-uri-to-file'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, dataUri, imageDataUri, snowflake } from '../fields'

const emojiName = z
  .string()
  .regex(/^\w{2,32}$/)
  .describe('2 to 32 letters, digits or underscores')

const emojiRoles = z
  .array(snowflake('Role'))
  .optional()
  .describe('Roles that may use the emoji; leave out for everyone')

export const emojiStickerTools = [
  defineTool({
    name: 'discord_list_emojis',
    toolset: 'emoji-stickers',
    command: ['emoji', 'list'],
    title: 'List custom emojis',
    description: 'List the custom emojis of a guild.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/emojis'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/emojis`),
  }),
  defineTool({
    name: 'discord_create_emoji',
    toolset: 'emoji-stickers',
    command: ['emoji', 'create'],
    title: 'Upload a custom emoji',
    description:
      'Upload a custom emoji to a guild. Needs the Create Expressions permission. The image is at most 256 KiB.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/emojis'],
    input: {
      guild_id: snowflake('Guild'),
      name: emojiName,
      image: imageDataUri,
      roles: emojiRoles,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, reason, ...body }) =>
      rest.request('POST', `/guilds/${guild_id}/emojis`, { body, reason }),
  }),
  defineTool({
    name: 'discord_edit_emoji',
    toolset: 'emoji-stickers',
    command: ['emoji', 'edit'],
    title: 'Edit a custom emoji',
    description: 'Rename a custom emoji or change the roles that may use it.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/emojis/{emoji_id}'],
    input: {
      guild_id: snowflake('Guild'),
      emoji_id: snowflake('Emoji'),
      name: emojiName.optional(),
      roles: emojiRoles,
      reason: auditLogReason,
    },
    run: (rest, { guild_id, emoji_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/emojis/${emoji_id}`, { body, reason }),
  }),
  defineTool({
    name: 'discord_delete_emoji',
    toolset: 'emoji-stickers',
    command: ['emoji', 'delete'],
    title: 'Delete a custom emoji',
    description: 'Delete a custom emoji from a guild.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/emojis/{emoji_id}'],
    input: { guild_id: snowflake('Guild'), emoji_id: snowflake('Emoji'), reason: auditLogReason },
    run: (rest, { guild_id, emoji_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/emojis/${emoji_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_list_stickers',
    toolset: 'emoji-stickers',
    command: ['sticker', 'list'],
    title: 'List stickers',
    description: 'List the custom stickers of a guild.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/stickers'],
    input: { guild_id: snowflake('Guild') },
    run: (rest, { guild_id }) => rest.request('GET', `/guilds/${guild_id}/stickers`),
  }),
  defineTool({
    name: 'discord_create_sticker',
    toolset: 'emoji-stickers',
    command: ['sticker', 'create'],
    title: 'Upload a sticker',
    description:
      'Upload a sticker to a guild: a PNG, APNG or GIF of 320 by 320 pixels, or a Lottie JSON for verified and partnered guilds, at most 512 KiB. Needs the Create Expressions permission.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /guilds/{guild_id}/stickers'],
    input: {
      guild_id: snowflake('Guild'),
      name: z.string().min(2).max(30),
      description: z.string().min(2).max(100).optional().describe('2 to 100 characters'),
      tags: z
        .string()
        .min(1)
        .max(200)
        .describe('Autocomplete keywords, such as the name of a related Unicode emoji'),
      file: dataUri(
        ['image/png', 'image/apng', 'image/gif', 'application/json'],
        'The sticker as a data URI, such as data:image/png;base64,iVBORw0...',
      ),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, name, description, tags, file, reason }) =>
      rest.request('POST', `/guilds/${guild_id}/stickers`, {
        form: { name, description: description ?? '', tags, file: dataUriToFile(file, 'sticker') },
        reason,
      }),
  }),
  defineTool({
    name: 'discord_edit_sticker',
    toolset: 'emoji-stickers',
    command: ['sticker', 'edit'],
    title: 'Edit a sticker',
    description: 'Change the name, description or tags of a guild sticker.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /guilds/{guild_id}/stickers/{sticker_id}'],
    input: {
      guild_id: snowflake('Guild'),
      sticker_id: snowflake('Sticker'),
      name: z.string().min(2).max(30).optional(),
      description: z
        .string()
        .min(2)
        .max(100)
        .nullable()
        .optional()
        .describe('2 to 100 characters; null clears it'),
      tags: z
        .string()
        .max(200)
        .optional()
        .describe('Autocomplete keywords, such as the name of a related Unicode emoji'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, sticker_id, reason, ...body }) =>
      rest.request('PATCH', `/guilds/${guild_id}/stickers/${sticker_id}`, { body, reason }),
  }),
  defineTool({
    name: 'discord_delete_sticker',
    toolset: 'emoji-stickers',
    command: ['sticker', 'delete'],
    title: 'Delete a sticker',
    description: 'Delete a custom sticker from a guild.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/stickers/{sticker_id}'],
    input: {
      guild_id: snowflake('Guild'),
      sticker_id: snowflake('Sticker'),
      reason: auditLogReason,
    },
    run: (rest, { guild_id, sticker_id, reason }) =>
      rest.request('DELETE', `/guilds/${guild_id}/stickers/${sticker_id}`, { reason }),
  }),
  defineTool({
    name: 'discord_get_emoji',
    toolset: 'emoji-stickers',
    command: ['emoji', 'get'],
    title: 'Get an emoji',
    description: 'Get one custom emoji of a guild, with the user who uploaded it.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /guilds/{guild_id}/emojis/{emoji_id}'],
    input: { guild_id: snowflake('Guild'), emoji_id: snowflake('Emoji') },
    run: (rest, { guild_id, emoji_id }) =>
      rest.request('GET', `/guilds/${guild_id}/emojis/${emoji_id}`),
  }),
  defineTool({
    name: 'discord_get_sticker',
    toolset: 'emoji-stickers',
    command: ['sticker', 'get'],
    title: 'Get a sticker',
    description:
      'Get a sticker by ID, including standard ones. With guild_id it is read from that guild, with the user who uploaded it.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /stickers/{sticker_id}', 'GET /guilds/{guild_id}/stickers/{sticker_id}'],
    input: {
      sticker_id: snowflake('Sticker'),
      guild_id: snowflake('Guild').optional().describe('Guild ID (snowflake) of a guild sticker'),
    },
    run: (rest, { sticker_id, guild_id }) =>
      rest.request(
        'GET',
        guild_id === undefined
          ? `/stickers/${sticker_id}`
          : `/guilds/${guild_id}/stickers/${sticker_id}`,
      ),
  }),
  defineTool({
    name: 'discord_list_sticker_packs',
    toolset: 'emoji-stickers',
    command: ['sticker', 'list-packs'],
    title: 'List sticker packs',
    description: 'List the standard sticker packs, or get one when pack_id is given.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /sticker-packs', 'GET /sticker-packs/{pack_id}'],
    input: { pack_id: snowflake('Sticker pack').optional() },
    run: (rest, { pack_id }) =>
      rest.request('GET', pack_id === undefined ? '/sticker-packs' : `/sticker-packs/${pack_id}`),
  }),
]
