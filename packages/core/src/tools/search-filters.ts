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

/** Most words allowed between the words of a search, so that they need not be adjacent. */
export const searchSlop = z
  .int()
  .min(0)
  .max(100)
  .optional()
  .describe('Most other words allowed between the words searched for')

export const searchHas = z.array(z.enum(SEARCH_HAS)).min(1)

const textList = (max: number) => z.array(z.string().min(1).max(max)).min(1).max(100).optional()

/** A list of IDs a search narrows to; `what` names them in the description. */
export const idList = (what: string, max: number) =>
  z.array(snowflake(what)).min(1).max(max).optional()

/** Input of Discord's message search that guild and DM searches share. */
export const searchFilters = {
  content: z.string().min(1).max(1024).optional().describe('Words to find'),
  author_ids: idList('User', 100).describe('Only messages by these users'),
  mentions: idList('User', 100).describe('Only messages that mention these users'),
  has: searchHas.optional().describe('Only messages that have all of these'),
  pinned: z
    .boolean()
    .optional()
    .describe('true for only pinned messages, false for only unpinned ones'),
  author_type: z
    .array(z.enum(['user', 'bot', 'webhook', '-user', '-bot', '-webhook']))
    .min(1)
    .max(6)
    .optional()
    .describe('Only messages by these kinds of author; a leading - leaves a kind out, as -bot'),
  mentions_role_ids: idList('Role', 100).describe('Only messages that mention these roles'),
  mention_everyone: z
    .boolean()
    .optional()
    .describe('Only messages that mention @everyone or @here'),
  replied_to_user_ids: idList('User', 100).describe('Only replies to these users'),
  replied_to_message_ids: idList('Message', 100).describe('Only replies to these messages'),
  link_hostnames: textList(256).describe(
    'Only messages linking to these hosts, such as github.com',
  ),
  embed_providers: textList(256).describe(
    'Only messages with embeds from these providers, such as YouTube',
  ),
  embed_types: z
    .array(z.enum(['image', 'video', 'gif', 'sound', 'article']))
    .min(1)
    .max(5)
    .optional()
    .describe('Only messages with embeds of these kinds'),
  attachment_extensions: textList(256).describe(
    'Only messages with attachments of these extensions, such as pdf',
  ),
  attachment_filenames: textList(1024).describe('Only messages with attachments of these names'),
  command_id: snowflake('Application command')
    .optional()
    .describe('Only messages from this application command; give command_name too'),
  command_name: z
    .string()
    .min(1)
    .max(32)
    .optional()
    .describe('Name of the application command in command_id; give command_id too'),
  slop: searchSlop,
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
  mentions_role_ids,
  replied_to_user_ids,
  replied_to_message_ids,
  link_hostnames,
  embed_providers,
  embed_types,
  attachment_extensions,
  attachment_filenames,
  ...filters
}: z.infer<z.ZodObject<typeof searchFilters>>) => {
  if ((filters.command_id === undefined) !== (filters.command_name === undefined)) {
    throw new Error('command_id and command_name must be given together.')
  }
  return {
    ...filters,
    author_id: author_ids,
    mentions_role_id: mentions_role_ids,
    replied_to_user_id: replied_to_user_ids,
    replied_to_message_id: replied_to_message_ids,
    link_hostname: link_hostnames,
    embed_provider: embed_providers,
    embed_type: embed_types,
    attachment_extension: attachment_extensions,
    attachment_filename: attachment_filenames,
    max_id: before,
    min_id: after,
  }
}
