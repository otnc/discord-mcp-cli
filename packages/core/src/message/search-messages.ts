import { z } from 'zod'
import { DiscordRestError } from '../rest/errors'
import type { QueryValue, RestClient } from '../rest/rest-client'

const INDEX_NOT_READY = 110000
const MAX_ATTEMPTS = 3
const MAX_WAIT_MS = 10_000
/** Discord sends retry_after 0 when it wants "a short delay". */
const MIN_WAIT_MS = 1000

const IndexNotReadySchema = z.looseObject({
  code: z.literal(INDEX_NOT_READY),
  retry_after: z.number().nonnegative(),
})
const SearchResultsSchema = z.looseObject({
  total_results: z.number(),
  messages: z.array(z.array(z.unknown())),
})
const TabResultsSchema = z.looseObject({ tabs: z.looseObject({ messages: SearchResultsSchema }) })

/**
 * A guild, or a DM or group DM, or every DM and group DM at once; only user
 * accounts can search DMs.
 */
export type SearchScope = { guildId: string } | { channelId: string } | { everyDm: true }

export type SearchMessagesOptions = {
  sleep?: (ms: number) => Promise<unknown>
}

/**
 * Searches the messages of a guild, a DM or group DM, or every DM at once, with Discord's
 * search filters, given as query parameters such as `content`, `author_id` or
 * `channel_id`. Every DM is searched by tab, with the filters as the `messages` tab. While they are not yet indexed, Discord answers 202 with a `retry_after`; this waits and
 * asks again a few times, at most 10 seconds each, before giving up. The
 * `messages` field, an array of one-message arrays, is flattened.
 *
 * @example
 * const { total_results, messages } = await searchMessages(rest, { guildId }, {
 *   content: 'release notes',
 *   channel_id: [channelId],
 * })
 */
export const searchMessages = async (
  rest: RestClient,
  scope: SearchScope,
  query: Record<string, QueryValue | undefined>,
  {
    sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
  }: SearchMessagesOptions = {},
) => {
  const { what, search } =
    'guildId' in scope
      ? {
          what: 'guild',
          search: () => rest.request('GET', `/guilds/${scope.guildId}/messages/search`, { query }),
        }
      : 'channelId' in scope
        ? {
            what: 'channel',
            search: () =>
              rest.request('GET', `/channels/${scope.channelId}/messages/search`, { query }),
          }
        : {
            what: 'account',
            search: () =>
              rest.request('POST', '/users/@me/messages/search/tabs', {
                body: { tabs: { messages: query } },
              }),
          }
  for (let attempt = 1; ; attempt++) {
    const response = await search()
    const notReady = IndexNotReadySchema.safeParse(response)
    if (!notReady.success) {
      const results =
        'everyDm' in scope
          ? TabResultsSchema.parse(response).tabs.messages
          : SearchResultsSchema.parse(response)
      return { ...results, messages: results.messages.flat() }
    }
    if (attempt === MAX_ATTEMPTS) {
      const seconds = Math.max(1, Math.ceil(notReady.data.retry_after))
      throw new DiscordRestError(
        `Discord is still indexing this ${what} for search. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`,
      )
    }
    await sleep(Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, notReady.data.retry_after * 1000)))
  }
}
