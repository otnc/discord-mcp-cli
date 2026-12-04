import { z } from 'zod'
import { snowflake } from './fields'

const SEARCH_HAS = [
  'image',
  'sound',
  'video',
  'file',
  'sticker',
  'embed',
  'link',
  'poll',
  'snapshot',
] as const

/** A list of IDs a search narrows to; `what` names them in the description. */
export const idList = (what: string, max: number) =>
  z.array(snowflake(what)).min(1).max(max).optional()

/** Input of Discord's message search that guild and DM searches share. */
export const searchFilters = {
  content: z.string().min(1).max(1024).optional().describe('Words to find'),
  author_ids: idList('User', 100).describe('Only messages by these users'),
  mentions: idList('User', 100).describe('Only messages that mention these users'),
  has: z
    .array(z.enum(SEARCH_HAS))
    .min(1)
    .optional()
    .describe('Only messages that have all of these'),
  pinned: z.boolean().optional(),
  before: snowflake('Message').optional().describe('Only messages before this message ID'),
  after: snowflake('Message').optional().describe('Only messages after this message ID'),
  sort_by: z.enum(['timestamp', 'relevance']).optional().describe('Default timestamp'),
  sort_order: z.enum(['desc', 'asc']).optional().describe('Default desc; ignored for relevance'),
  limit: z.int().min(1).max(25).optional().describe('Messages per call (default 25)'),
  offset: z.int().min(0).max(9975).optional().describe('Skip this many results'),
}

/** Turns `searchFilters` input into the query parameter names Discord uses. */
export const searchQuery = ({
  author_ids,
  before,
  after,
  ...filters
}: z.infer<z.ZodObject<typeof searchFilters>>) => ({
  ...filters,
  author_id: author_ids,
  max_id: before,
  min_id: after,
})
