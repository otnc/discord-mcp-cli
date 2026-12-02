import { z } from 'zod'
import { DiscordRestError } from '../rest/errors'
import type { RestClient } from '../rest/rest-client'

/** The most messages Discord returns for one request. */
const PAGE_SIZE = 100
const DEFAULT_LIMIT = 50

const MessagePageSchema = z.array(z.looseObject({ id: z.string() }))
type Message = z.infer<typeof MessagePageSchema>[number]

export type FetchMessagesOptions = {
  /** Number of messages to get; above 100 it takes several requests. Defaults to 50. */
  limit?: number
  before?: string
  after?: string
  /** Gets one page centred on this message, so `limit` stays at most 100. */
  around?: string
}

const newestFirst = (a: Message, b: Message) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1)

/**
 * Gets up to `limit` messages of a channel, newest first, requesting pages of
 * 100 and moving the `before` or `after` cursor until the limit is reached or
 * the channel has no more. Discord takes at most one of `before`, `after` and
 * `around`, so giving more than one is refused.
 *
 * @example
 * const latest = await fetchMessages(rest, channelId, { limit: 300 })
 * const newer = await fetchMessages(rest, channelId, { after: lastSeenId, limit: 500 })
 */
export const fetchMessages = async (
  rest: RestClient,
  channelId: string,
  { limit = DEFAULT_LIMIT, before, after, around }: FetchMessagesOptions = {},
) => {
  if ([before, after, around].filter((cursor) => cursor !== undefined).length > 1) {
    throw new DiscordRestError('Give at most one of before, after and around.')
  }
  const path = `/channels/${channelId}/messages`
  const getPage = async (query: Record<string, string | number | undefined>) =>
    MessagePageSchema.parse(await rest.request('GET', path, { query }))

  if (around !== undefined) {
    if (limit > PAGE_SIZE) {
      throw new DiscordRestError(`Discord returns at most ${PAGE_SIZE} messages around a message.`)
    }
    return (await getPage({ limit, around })).sort(newestFirst)
  }

  const direction = after === undefined ? 'before' : 'after'
  const messages: Message[] = []
  let cursor = after ?? before
  while (messages.length < limit) {
    const count = Math.min(PAGE_SIZE, limit - messages.length)
    const page = (await getPage({ limit: count, [direction]: cursor })).sort(newestFirst)
    messages.push(...page)
    if (page.length < count) break
    cursor = direction === 'before' ? page.at(-1)?.id : page[0]?.id
  }
  return messages.sort(newestFirst)
}
