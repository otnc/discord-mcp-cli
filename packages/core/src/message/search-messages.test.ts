import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from '../rest/rest-client'
import { searchMessages } from './search-messages'

const GUILD = '100000000000000001'
const notIndexed = (retryAfter: number) => ({
  message: 'Index not yet available. Try again later',
  code: 110000,
  documents_indexed: 0,
  retry_after: retryAfter,
})
const results = {
  total_results: 1,
  doing_deep_historical_index: false,
  messages: [[{ id: '1', content: 'hit' }]],
}

const createRest = (...responses: unknown[]) => {
  const request = vi.fn(async () => responses.shift())
  return { rest: { request } as unknown as RestClient, request }
}

describe('searchMessages', () => {
  it('sends the filters as query parameters and flattens the message list', async () => {
    const { rest, request } = createRest(results)
    const found = await searchMessages(
      rest,
      { guildId: GUILD },
      { content: 'hit', author_id: ['2'] },
    )
    expect(request).toHaveBeenCalledWith('GET', `/guilds/${GUILD}/messages/search`, {
      query: { content: 'hit', author_id: ['2'] },
    })
    expect(found).toEqual({ ...results, messages: [{ id: '1', content: 'hit' }] })
  })

  it('searches every DM by tab, sending the filters as the messages tab', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest, request } = createRest(notIndexed(0), {
      analytics_id: 'a',
      tabs: { messages: { ...results, cursor: {} } },
    })
    const found = await searchMessages(
      rest,
      { everyDm: true },
      { content: 'hit', author_id: ['2'], max_id: undefined },
      { sleep },
    )
    expect(request).toHaveBeenCalledWith('POST', '/users/@me/messages/search/tabs', {
      body: { tabs: { messages: { content: 'hit', author_id: ['2'], max_id: undefined } } },
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(found).toEqual({ ...results, cursor: {}, messages: [{ id: '1', content: 'hit' }] })
  })

  it('names the account while its DMs are being indexed', async () => {
    const { rest } = createRest(notIndexed(1), notIndexed(1), notIndexed(1))
    await expect(
      searchMessages(rest, { everyDm: true }, {}, { sleep: async () => undefined }),
    ).rejects.toThrow('Discord is still indexing this account for search.')
  })

  it('searches a DM channel, and names it while it is being indexed', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest, request } = createRest(notIndexed(1), notIndexed(1), notIndexed(1))
    await expect(
      searchMessages(rest, { channelId: '300' }, { content: 'hit' }, { sleep }),
    ).rejects.toThrow('Discord is still indexing this channel for search.')
    expect(request).toHaveBeenCalledWith('GET', '/channels/300/messages/search', {
      query: { content: 'hit' },
    })
  })

  it('waits for retry_after while the guild is being indexed, then returns the results', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest, request } = createRest(notIndexed(2), notIndexed(0), results)
    const found = await searchMessages(rest, { guildId: GUILD }, {}, { sleep })
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 1000])
    expect(request).toHaveBeenCalledTimes(3)
    expect(found.total_results).toBe(1)
  })

  it('gives up after a few tries with a message that says when to try again', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest, request } = createRest(notIndexed(1), notIndexed(1), notIndexed(4.2))
    await expect(searchMessages(rest, { guildId: GUILD }, {}, { sleep })).rejects.toThrow(
      'Discord is still indexing this guild for search. Try again in 5 seconds.',
    )
    expect(request).toHaveBeenCalledTimes(3)
  })

  it('caps a long retry_after so a call does not hang', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest } = createRest(notIndexed(600), results)
    await searchMessages(rest, { guildId: GUILD }, {}, { sleep })
    expect(sleep).toHaveBeenCalledWith(10_000)
  })

  it('says "1 second" when Discord asks for a short wait', async () => {
    const sleep = vi.fn(async (_ms: number) => undefined)
    const { rest } = createRest(notIndexed(0), notIndexed(0), notIndexed(0))
    await expect(searchMessages(rest, { guildId: GUILD }, {}, { sleep })).rejects.toThrow(
      'Try again in 1 second.',
    )
  })
})
