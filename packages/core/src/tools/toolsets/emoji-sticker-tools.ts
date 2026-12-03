import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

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
      image: z
        .string()
        .regex(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[A-Za-z0-9+/]+=*$/)
        .describe('The image as a data URI, such as data:image/png;base64,iVBORw0...'),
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
      description: z.string().min(2).max(100).nullable().optional(),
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
]
