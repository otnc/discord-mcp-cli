import { z } from 'zod'
import { snowflake } from './fields'

type MessageFlag = 'SUPPRESS_EMBEDS' | 'SUPPRESS_NOTIFICATIONS' | 'IS_COMPONENTS_V2'

const flagBit = (flag: MessageFlag) => {
  switch (flag) {
    case 'SUPPRESS_EMBEDS':
      return 1 << 2
    case 'SUPPRESS_NOTIFICATIONS':
      return 1 << 12
    case 'IS_COMPONENTS_V2':
      return 1 << 15
  }
}

const flagEffect = (flag: MessageFlag) => {
  switch (flag) {
    case 'SUPPRESS_EMBEDS':
      return 'SUPPRESS_EMBEDS hides link previews'
    case 'SUPPRESS_NOTIFICATIONS':
      return 'SUPPRESS_NOTIFICATIONS sends without a notification'
    case 'IS_COMPONENTS_V2':
      return 'IS_COMPONENTS_V2 lays the message out with components only'
  }
}

/** Message flags by name, out of those a route lets the caller set; `flagBits` turns them into what Discord reads. */
export const messageFlags = (flags: readonly [MessageFlag, ...MessageFlag[]]) =>
  z
    .array(z.enum(flags))
    .optional()
    .describe(`Message flags: ${flags.map(flagEffect).join(', ')}`)

/**
 * The bit field of message flags given by name, or nothing when none are given.
 *
 * @example
 * flagBits(['SUPPRESS_EMBEDS', 'SUPPRESS_NOTIFICATIONS']) // => 4100
 */
export const flagBits = (flags: readonly MessageFlag[] | undefined) =>
  flags?.reduce((bits, flag) => bits | flagBit(flag), 0)

export const stickerIds = z
  .array(snowflake('Sticker'))
  .max(3)
  .optional()
  .describe('Stickers to send, up to 3')

/** A custom client theme shared in a message, which recipients can apply. */
export const sharedClientTheme = z
  .object({
    colors: z
      .array(z.string().regex(/^[0-9a-fA-F]{6}$/))
      .min(1)
      .max(5)
      .describe('1 to 5 hex colors without #, such as ff0000'),
    gradient_angle: z.int().min(0).max(360).describe('Angle of the gradient in degrees'),
    base_mix: z
      .int()
      .min(0)
      .max(100)
      .describe('How much of the base theme shows through, 0 to 100'),
    base_theme: z
      .int()
      .min(0)
      .max(4)
      .nullable()
      .optional()
      .describe('0 unset, 1 dark, 2 light, 3 darker, 4 midnight'),
  })
  .optional()
  .describe('A custom client theme to share in the message, which recipients can apply')

export const tts = z.boolean().optional().describe('Read the message aloud with text to speech')

export const messageNonce = {
  nonce: z
    .string()
    .min(1)
    .max(25)
    .optional()
    .describe('A value of your choice that identifies this send, such as a retry key'),
  enforce_nonce: z
    .boolean()
    .optional()
    .describe('Return the message already sent with this nonce instead of sending it again'),
}

export const keepAttachments = z
  .array(snowflake('Attachment'))
  .max(10)
  .optional()
  .describe('IDs of the attachments to keep; the others are removed. Left out, all stay')

/** The `attachments` of an edit body that keeps only `ids`, or nothing when `ids` is left out. */
export const keptAttachments = (ids: readonly string[] | undefined) => ids?.map((id) => ({ id }))

/** Webhooks drop the components of a request unless the query asks to use them. */
export const withComponents = (components: readonly unknown[] | undefined) =>
  components === undefined ? undefined : true
