import { z } from 'zod'

const MAX_EMBED_TEXT = 6000

const link = z.string().max(2048)
const media = z.looseObject({
  url: link.describe('An https URL, or attachment://name for an attached file'),
})

const embed = z.looseObject({
  title: z.string().max(256).optional(),
  description: z.string().max(4096).optional(),
  url: link.optional().describe('Link of the title'),
  color: z.int().min(0).max(0xffffff).optional().describe('RGB color as an integer'),
  timestamp: z.iso
    .datetime({ offset: true })
    .optional()
    .describe('ISO 8601 time shown in the footer'),
  footer: z.looseObject({ text: z.string().max(2048), icon_url: link.optional() }).optional(),
  image: media.optional(),
  thumbnail: media.optional(),
  author: z
    .looseObject({ name: z.string().max(256), url: link.optional(), icon_url: link.optional() })
    .optional(),
  fields: z
    .array(
      z.looseObject({
        name: z.string().max(256),
        value: z.string().max(1024),
        inline: z.boolean().optional(),
      }),
    )
    .max(25)
    .optional(),
})

type Embed = z.infer<typeof embed>

const textLength = ({ title, description, footer, author, fields }: Embed) =>
  [
    title,
    description,
    footer?.text,
    author?.name,
    ...(fields ?? []).flatMap(({ name, value }) => [name, value]),
  ]
    .map((text) => text?.length ?? 0)
    .reduce((total, length) => total + length, 0)

/**
 * Embeds of a message, up to 10, with the limits Discord puts on each part and
 * on their text together. Keys the schema does not list are passed on as they are.
 */
export const messageEmbeds = z
  .array(embed)
  .max(10)
  .refine(
    (embeds) =>
      embeds.map(textLength).reduce((total, length) => total + length, 0) <= MAX_EMBED_TEXT,
    {
      error: `The text of all embeds together must be at most ${MAX_EMBED_TEXT} characters`,
    },
  )
