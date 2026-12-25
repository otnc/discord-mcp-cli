import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createGatewayStoreReader } from './create-gateway-store-reader'
import { createGatewayStoreWriter } from './create-gateway-store-writer'
import { defaultGatewayStorePath } from './default-gateway-store-path'

const ME = '100'
const AT = '2026-12-01T00:00:00.000Z'

const openStore = () => {
  const db = new DatabaseSync(':memory:')
  const writer = createGatewayStoreWriter(db)
  const reader = createGatewayStoreReader(db)
  writer.record(
    {
      t: 'READY',
      s: 1,
      d: { session_id: 'session-1', user: { id: ME }, analytics_token: 'secret' },
    },
    AT,
  )
  return { writer, reader }
}

const message = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  channel_id: '10',
  guild_id: '20',
  author: { id: '200' },
  content: `message ${id}`,
  mentions: [],
  ...fields,
})

const created = (data: object, receivedAt = AT) =>
  [{ t: 'MESSAGE_CREATE', s: 2, d: data }, receivedAt] as const

describe('Gateway store', () => {
  it('remembers the session from READY without storing READY itself', () => {
    const { reader } = openStore()
    expect(reader.session(new Date(AT))).toMatchObject({ user_id: ME, session_id: 'session-1' })
    expect(reader.events({ limit: 10 }).events).toEqual([])
  })

  it.each([
    ['a DM', { guild_id: undefined }, true],
    ['a mention of the account', { mentions: [{ id: ME }] }, true],
    ['a reply to the account', { referenced_message: { author: { id: ME } } }, true],
    ['a guild message to others', {}, false],
    ['the account mentioning itself', { author: { id: ME }, mentions: [{ id: ME }] }, false],
    ['the account writing a DM', { author: { id: ME }, guild_id: undefined }, false],
  ])('counts %s as addressed to the account: %s', (_, fields, toMe) => {
    const { writer, reader } = openStore()
    writer.record(...created(message('1', fields)))
    expect(reader.messages({ toMe: true, limit: 10 }).messages).toHaveLength(toMe ? 1 : 0)
    expect(reader.messages({ limit: 10 }).messages).toHaveLength(1)
  })

  it('applies edits and hides deleted messages unless asked for them', () => {
    const { writer, reader } = openStore()
    writer.record(...created(message('1')))
    writer.record(...created(message('2')))
    writer.record(...created(message('3')))
    writer.record(
      { t: 'MESSAGE_UPDATE', s: 3, d: { id: '1', channel_id: '10', content: 'edited' } },
      AT,
    )
    writer.record({ t: 'MESSAGE_DELETE', s: 4, d: { id: '2', channel_id: '10' } }, AT)
    writer.record({ t: 'MESSAGE_DELETE_BULK', s: 5, d: { ids: ['3'], channel_id: '10' } }, AT)
    expect(reader.messages({ limit: 10 }).messages).toEqual([
      expect.objectContaining({ id: '1', content: 'edited', author: { id: '200' } }),
    ])
    expect(reader.messages({ includeDeleted: true, limit: 10 }).messages).toEqual([
      expect.objectContaining({ id: '1' }),
      expect.objectContaining({ id: '2', deleted: true }),
      expect.objectContaining({ id: '3', deleted: true }),
    ])
  })

  it('reads the newest rows oldest first, then only what arrived after the cursor', () => {
    const { writer, reader } = openStore()
    for (const id of ['1', '2', '3']) writer.record(...created(message(id)))
    const first = reader.messages({ limit: 2 })
    expect(first.messages.map(({ id }) => id)).toEqual(['2', '3'])
    expect(reader.messages({ after: first.cursor, limit: 10 })).toEqual({
      messages: [],
      cursor: first.cursor,
    })
    writer.record(...created(message('4')))
    writer.record(...created(message('5')))
    writer.record(...created(message('6')))
    const next = reader.messages({ after: first.cursor, limit: 2 })
    expect(next.messages.map(({ id }) => id)).toEqual(['4', '5'])
    expect(reader.messages({ after: next.cursor, limit: 2 }).messages.map(({ id }) => id)).toEqual([
      '6',
    ])
  })

  it('filters messages by channel and guild', () => {
    const { writer, reader } = openStore()
    writer.record(...created(message('1')))
    writer.record(...created(message('2', { channel_id: '11', guild_id: '21' })))
    expect(reader.messages({ channelId: '11', limit: 10 }).messages.map(({ id }) => id)).toEqual([
      '2',
    ])
    expect(reader.messages({ guildId: '20', limit: 10 }).messages.map(({ id }) => id)).toEqual([
      '1',
    ])
  })

  it('logs events by type and location, leaving noisy ones out', () => {
    const { writer, reader } = openStore()
    writer.record({ t: 'TYPING_START', s: 2, d: { channel_id: '10' } }, AT)
    writer.record(...created(message('1')))
    writer.record({ t: 'INTERACTION_SUCCESS', s: 3, d: { id: '9', nonce: 'n' } }, AT)
    writer.record({ t: 'MESSAGE_REACTION_ADD', s: 4, d: { channel_id: '11', guild_id: '20' } }, AT)
    expect(reader.events({ limit: 10 }).events.map(({ type }) => type)).toEqual([
      'MESSAGE_CREATE',
      'INTERACTION_SUCCESS',
      'MESSAGE_REACTION_ADD',
    ])
    expect(reader.events({ types: ['INTERACTION_SUCCESS'], limit: 10 }).events).toEqual([
      { type: 'INTERACTION_SUCCESS', received_at: AT, data: { id: '9', nonce: 'n' } },
    ])
    expect(reader.events({ channelId: '11', limit: 10 }).events.map(({ type }) => type)).toEqual([
      'MESSAGE_REACTION_ADD',
    ])
    expect(reader.events({ guildId: '20', limit: 10 }).events).toHaveLength(2)
  })

  it('prunes rows received before a time', () => {
    const { writer, reader } = openStore()
    writer.record(...created(message('1'), '2026-11-01T00:00:00.000Z'))
    writer.record(...created(message('2'), '2026-12-01T00:00:00.000Z'))
    writer.prune('2026-11-15T00:00:00.000Z')
    expect(reader.messages({ limit: 10 }).messages.map(({ id }) => id)).toEqual(['2'])
    expect(reader.events({ limit: 10 }).events).toHaveLength(1)
  })

  it('returns messages stored after a cursor once every older message was pruned', () => {
    const { writer, reader } = openStore()
    writer.record(...created(message('1'), '2026-11-01T00:00:00.000Z'))
    writer.record(...created(message('2'), '2026-11-01T00:00:00.000Z'))
    const { cursor } = reader.messages({ limit: 10 })
    writer.prune('2026-11-15T00:00:00.000Z')
    writer.record(...created(message('3')))
    const next = reader.messages({ after: cursor, limit: 10 })
    expect(next.messages.map(({ id }) => id)).toEqual(['3'])
    expect(next.cursor).toBeGreaterThan(cursor)
  })

  it('reports the connection status', () => {
    const { writer, reader } = openStore()
    writer.setStatus('reconnecting', AT, 'Discord asked to reconnect')
    expect(reader.session(new Date(AT))).toEqual({
      user_id: ME,
      session_id: 'session-1',
      status: 'reconnecting',
      status_at: AT,
      status_detail: 'Discord asked to reconnect',
      alive_at: AT,
    })
  })

  describe('when the daemon stops writing', () => {
    const SECOND = 1000
    const later = (ms: number) => new Date(Date.parse(AT) + ms)

    it.each(['connecting', 'connected', 'reconnecting'] as const)(
      'still reports %s 90 seconds after the daemon last wrote',
      (status) => {
        const { writer, reader } = openStore()
        writer.setStatus(status, AT)
        expect(reader.session(later(90 * SECOND)).status).toBe(status)
      },
    )

    it.each(['connecting', 'connected', 'reconnecting'] as const)(
      'reports %s as stopped once the daemon has been silent for longer',
      (status) => {
        const { writer, reader } = openStore()
        writer.setStatus(status, AT)
        expect(reader.session(later(91 * SECOND))).toMatchObject({
          status: 'stopped',
          status_at: AT,
          status_detail: `The daemon has not written since ${AT}; it exited without recording why`,
        })
      },
    )

    it('counts from the last time the daemon marked itself alive', () => {
      const { writer, reader } = openStore()
      writer.setStatus('connected', AT)
      writer.markAlive(later(60 * SECOND).toISOString())
      expect(reader.session(later(120 * SECOND)).status).toBe('connected')
    })

    it('keeps the reason of a daemon that recorded its stop', () => {
      const { writer, reader } = openStore()
      writer.setStatus('stopped', AT, 'Stopped by the user')
      expect(reader.session(later(3600 * SECOND)).status_detail).toBe('Stopped by the user')
    })
  })
})

describe('defaultGatewayStorePath', () => {
  it.each([
    [
      'XDG_STATE_HOME',
      { env: { XDG_STATE_HOME: '/state' }, platform: 'linux' as const, homeDir: '/home/me' },
      '/state/discord-mcp-cli/gateway/bot%2Fmain.sqlite',
    ],
    [
      'the home directory when XDG_STATE_HOME is empty',
      { env: { XDG_STATE_HOME: '' }, platform: 'darwin' as const, homeDir: '/Users/me' },
      '/Users/me/.local/state/discord-mcp-cli/gateway/bot%2Fmain.sqlite',
    ],
    [
      'LOCALAPPDATA on Windows',
      {
        env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' },
        platform: 'win32' as const,
        homeDir: 'C:\\Users\\me',
      },
      'C:\\Users\\me\\AppData\\Local\\discord-mcp-cli\\gateway\\bot%2Fmain.sqlite',
    ],
  ])('uses %s', (_, options, expected) => {
    expect(defaultGatewayStorePath({ ...options, profileName: 'bot/main' })).toBe(expected)
  })
})
