import { z } from 'zod'
import { snowflake } from './fields'

const pollText = z.string().min(1).max(300)

export const messagePoll = z
  .looseObject({
    question: z.looseObject({ text: pollText }),
    answers: z
      .array(
        z.looseObject({
          poll_media: z.looseObject({
            text: pollText.optional(),
            emoji: z
              .looseObject({
                id: snowflake('Emoji').optional().describe('A custom emoji'),
                name: z.string().max(32).optional().describe('A Unicode emoji'),
              })
              .optional(),
          }),
        }),
      )
      .min(1)
      .max(10),
    duration: z
      .int()
      .min(1)
      .max(768)
      .optional()
      .describe('Hours the poll stays open, up to 32 days; 24 when left out'),
    allow_multiselect: z.boolean().optional(),
  })
  .optional()
  .describe(
    'A poll, such as {"question":{"text":"Lunch?"},"answers":[{"poll_media":{"text":"Pizza"}}]}',
  )
