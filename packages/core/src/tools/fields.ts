import { z } from 'zod'
import { messageEmbeds } from './message-embeds'

export const snowflake = (what: string) =>
  z
    .string()
    .regex(/^\d{17,20}$/)
    .describe(`${what} ID (snowflake)`)

/** A color as an RGB integer, such as 16711680 (0xff0000) for red. */
export const rgbColor = z.int().min(0).max(0xffffff)

/** Display name styles, which need Nitro on a user account. */
export const displayNameStyle = {
  display_name_font_id: z
    .int()
    .nullable()
    .optional()
    .describe(
      'Display name font: 11 gg Sans (default), 3 Sakura, 4 Jellybean, 6 Modern, 7 Medieval, 8 8Bit, 10 Vampyre, 12 Tempo, 13 Monkey Bars, 14 Mainframe, 15 Headbang, 16 Journal. Needs Nitro on a user account',
    ),
  display_name_effect_id: z
    .int()
    .nullable()
    .optional()
    .describe(
      'Display name effect: 1 solid, 2 gradient, 3 neon, 4 toon, 5 pop, 6 glow, 7 prism, 8 gummy. Needs Nitro on a user account',
    ),
  display_name_colors: z
    .array(rgbColor)
    .min(1)
    .max(2)
    .nullable()
    .optional()
    .describe('Up to 2 display name colors as RGB integers. Needs Nitro on a user account'),
}

/** Profile theme fields, which need Nitro, for the account profile and a guild profile alike. */
export const profileTheme = {
  accent_color: rgbColor
    .nullable()
    .optional()
    .describe('Banner color as an RGB integer, shown when there is no banner image'),
  theme_colors: z
    .array(rgbColor)
    .length(2)
    .nullable()
    .optional()
    .describe('Primary and accent profile theme colors as RGB integers. Needs Nitro'),
  profile_effect_id: snowflake('Profile effect')
    .nullable()
    .optional()
    .describe('ID of an owned profile effect, which animates over the profile. Needs Nitro'),
}

export const BOT_OR_USER = ['bot', 'user'] as const

/** For routes of Discord's client API, which only user accounts may call. */
export const USER_ONLY = ['user'] as const

/**
 * A file passed as a base64 data URI of one of `types`. The `data-uri` format
 * lets `discord-cli` read the option from a file path instead.
 */
export const dataUri = (types: readonly string[], description: string) =>
  z
    .string()
    .regex(new RegExp(`^data:(?:${types.join('|')});base64,[A-Za-z0-9+/]+=*$`))
    .meta({ format: 'data-uri' })
    .describe(description)

export const imageDataUri = dataUri(
  ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'],
  'The image as a data URI, such as data:image/png;base64,iVBORw0...',
)

export const autoArchiveDuration = z
  .union([z.literal(60), z.literal(1440), z.literal(4320), z.literal(10080)])
  .describe('Minutes of inactivity before a thread is archived: 60, 1440, 4320 or 10080')

export const bypassesVerification = z
  .boolean()
  .optional()
  .describe('Let the member skip the verification level of the guild')

/** `flags` of a member body: BYPASSES_VERIFICATION is the only member flag a caller can set. */
export const memberFlags = (bypassesVerification: boolean | undefined) =>
  bypassesVerification === undefined ? undefined : bypassesVerification ? 1 << 2 : 0

export const auditLogReason = z
  .string()
  .max(512)
  .optional()
  .describe('Reason for the guild audit log')

export const reactionEmoji = z
  .string()
  .min(1)
  .describe('A Unicode emoji such as 👍, or a custom emoji as name:id')

/** Path of a message's reactions with one emoji, which must be URL-encoded. */
export const reactionPath = (channelId: string, messageId: string, emoji: string) =>
  `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`

/** Longer content is sent as several messages; this caps one call at 10 of them. */
const MAX_SPLIT_CONTENT = 20_000

/**
 * Who a message may ping. The server's allowed mentions setting still applies
 * on top, so a call can only narrow it.
 */
export const allowedMentions = z
  .object({
    parse: z
      .array(z.enum(['users', 'roles', 'everyone']))
      .optional()
      .describe(
        'Mention types in the content that ping: users, roles, everyone for @everyone and @here',
      ),
    users: z
      .array(snowflake('User'))
      .max(100)
      .optional()
      .describe('Only these mentioned users ping; leave users out of parse then'),
    roles: z
      .array(snowflake('Role'))
      .max(100)
      .optional()
      .describe('Only these mentioned roles ping; leave roles out of parse then'),
    replied_user: z
      .boolean()
      .optional()
      .describe('Whether a reply pings its author (default false)'),
  })
  .optional()
  .describe(
    'Who the message may ping; {} pings nobody. Without it, everything mentioned pings, within what the server allows',
  )

export const messageContent = {
  content: z.string().max(2000).optional().describe('Message text, up to 2000 characters'),
  allowed_mentions: allowedMentions,
  embeds: messageEmbeds
    .optional()
    .describe(
      'Embeds, up to 10: title, description, url, color, timestamp, footer, image, thumbnail, author and fields',
    ),
}

export const splitContent = z
  .string()
  .max(MAX_SPLIT_CONTENT)
  .optional()
  .describe(
    `Message text, up to ${MAX_SPLIT_CONTENT} characters; over 2000 it is sent as several messages`,
  )
