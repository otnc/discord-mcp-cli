import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from '../rest/rest-client'
import { fetchMessages } from './fetch-messages'

const CHANNEL = '1'
/** 250 message IDs in the channel, oldest first. */
const ids = Array.from({ length: 250 }, (_, i) => String(200000000000000000n + BigInt(i)))
const id = (index: number) => ids.at(index) as string

/** Answers like Discord: up to `limit` messages next to the cursor, newest first. */
const createRest = () => {
  const request = vi.fn(
    async (_method: string, _path: string, { query }: { query: Record<string, unknown> }) => {
      const limit = Number(query.limit)
      const before = query.before === undefined ? undefined : BigInt(String(query.before))
      const after = query.after === undefined ? undefined : BigInt(String(query.after))
      const selected =
        after !== undefined
          ? ids.filter((candidate) => BigInt(candidate) > after).slice(0, limit)
          : ids
              .filter((candidate) => before === undefined || BigInt(candidate) < before)
              .slice(-limit)
      return selected.reverse().map((messageId) => ({ id: messageId, content: 'x' }))
    },
  )
  return { rest: { request } as unknown as RestClient, request }
}

const queries = (request: ReturnType<typeof createRest>['request']) =>
  request.mock.calls.map(([, , options]) => options.query)

describe('fetchMessages', () => {
  it('pages backwards from the newest message until the limit, newest first', async () => {
    const { rest, request } = createRest()
    const messages = await fetchMessages(rest, CHANNEL, { limit: 230 })
    expect(messages.map((message) => message.id)).toEqual(ids.slice(-230).reverse())
    expect(queries(request)).toEqual([
      { limit: 100, before: undefined },
      { limit: 100, before: id(-100) },
      { limit: 30, before: id(-200) },
    ])
    expect(request.mock.calls[0][1]).toBe(`/channels/${CHANNEL}/messages`)
  })

  it('stops when the channel runs out of messages', async () => {
    const { rest, request } = createRest()
    const messages = await fetchMessages(rest, CHANNEL, { limit: 500, before: id(120) })
    expect(messages).toHaveLength(120)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('pages forwards from after, still returning newest first', async () => {
    const { rest, request } = createRest()
    const messages = await fetchMessages(rest, CHANNEL, { limit: 150, after: id(9) })
    expect(messages.map((message) => message.id)).toEqual(ids.slice(10, 160).reverse())
    expect(queries(request)).toEqual([
      { limit: 100, after: id(9) },
      { limit: 50, after: id(109) },
    ])
  })

  it('gets one page around a message', async () => {
    const { rest, request } = createRest()
    await fetchMessages(rest, CHANNEL, { limit: 20, around: id(50) })
    expect(queries(request)).toEqual([{ limit: 20, around: id(50) }])
  })

  it('refuses more than 100 messages around a message', async () => {
    const { rest } = createRest()
    await expect(fetchMessages(rest, CHANNEL, { limit: 101, around: id(50) })).rejects.toThrow(
      'Discord returns at most 100 messages around a message.',
    )
  })

  it('refuses more than one of before, after and around', async () => {
    const { rest, request } = createRest()
    await expect(fetchMessages(rest, CHANNEL, { before: id(10), after: id(5) })).rejects.toThrow(
      'Give at most one of before, after and around.',
    )
    expect(request).not.toHaveBeenCalled()
  })

  it('gets 50 messages by default', async () => {
    const { rest } = createRest()
    expect(await fetchMessages(rest, CHANNEL)).toHaveLength(50)
  })
})
