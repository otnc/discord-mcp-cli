import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { GatewayDispatch } from '../gateway/gateway-payload'
import { GATEWAY_STORE_SCHEMA } from './gateway-store-schema'

// Too large or too frequent to be worth keeping. READY also carries tokens of a
// user session, such as analytics_token, that must not land on disk.
const UNSTORED_EVENTS = new Set([
  'READY',
  'READY_SUPPLEMENTAL',
  'GUILD_CREATE',
  'GUILD_MEMBERS_CHUNK',
  'PRESENCE_UPDATE',
  'PASSIVE_UPDATE_V1',
  'PASSIVE_UPDATE_V2',
  'SESSIONS_REPLACE',
  'TYPING_START',
])

const LocationSchema = z.object({
  guild_id: z.string().optional(),
  channel_id: z.string().optional(),
})
const ReadySchema = z.object({ session_id: z.string(), user: z.object({ id: z.string() }) })
const MessageSchema = z.object({
  id: z.string(),
  channel_id: z.string(),
  guild_id: z.string().optional(),
  author: z.object({ id: z.string() }),
  mentions: z.array(z.object({ id: z.string() })).default([]),
  referenced_message: z.object({ author: z.object({ id: z.string() }) }).nullish(),
})
const MessageUpdateSchema = z.object({ id: z.string() })
const MessageDeleteSchema = z.object({ id: z.string() })
const MessageDeleteBulkSchema = z.object({ ids: z.array(z.string()) })

/** The session key that keeps the highest message cursor given out so far. */
export const LAST_MESSAGE_CURSOR = 'last_message_cursor'

export type GatewayStatus = 'connecting' | 'connected' | 'reconnecting' | 'stopped'

/** How often a running daemon calls `markAlive`; readers allow three missed marks. */
export const GATEWAY_ALIVE_INTERVAL_MS = 30_000

/**
 * Writes what a Gateway connection receives into the store, creating its
 * tables first. `record` takes every dispatched event: it remembers the
 * session from `READY`, keeps messages up to date, and appends the rest to
 * the event log, leaving out noisy events and `READY` itself.
 *
 * A message counts as addressed to the account when it is a DM, mentions the
 * account, or replies to one of its messages, and someone else wrote it.
 *
 * @example
 * const store = createGatewayStoreWriter(new DatabaseSync(path))
 * gateway.events.on('dispatch', (event) => store.record(event, new Date().toISOString()))
 */
export const createGatewayStoreWriter = (db: DatabaseSync) => {
  db.exec(GATEWAY_STORE_SCHEMA)
  // SQLite reuses the rowid of a deleted last row, so the highest one is kept apart from the rows: a reader that pages by rowid would otherwise miss messages stored after a prune.
  const lastMessageCursor = `max(
    coalesce((SELECT CAST(value AS INTEGER) FROM session WHERE key = '${LAST_MESSAGE_CURSOR}'), 0),
    coalesce((SELECT max(rowid) FROM messages), 0)
  )`
  const readLastMessageCursor = db.prepare(`SELECT ${lastMessageCursor} AS value`)
  const insertEvent = db.prepare(
    'INSERT INTO events (type, received_at, guild_id, channel_id, data) VALUES (?, ?, ?, ?, ?)',
  )
  const upsertMessage = db.prepare(
    `INSERT INTO messages (rowid, id, channel_id, guild_id, author_id, to_me, received_at, data)
     VALUES (${lastMessageCursor} + 1, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET data = excluded.data`,
  )
  const patchMessage = db.prepare('UPDATE messages SET data = json_patch(data, ?) WHERE id = ?')
  const markDeleted = db.prepare('UPDATE messages SET deleted = 1 WHERE id = ?')
  const setValue = db.prepare(
    'INSERT INTO session (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  )
  const readValue = db.prepare('SELECT value FROM session WHERE key = ?')
  const pruneEvents = db.prepare('DELETE FROM events WHERE received_at < ?')
  const pruneMessages = db.prepare('DELETE FROM messages WHERE received_at < ?')

  const userId = () => (readValue.get('user_id') as { value: string } | undefined)?.value

  const recordMessage = (data: unknown, receivedAt: string) => {
    const message = MessageSchema.parse(data)
    const me = userId()
    const toMe =
      message.author.id !== me &&
      (message.guild_id === undefined ||
        message.mentions.some(({ id }) => id === me) ||
        message.referenced_message?.author.id === me)
    upsertMessage.run(
      message.id,
      message.channel_id,
      message.guild_id ?? null,
      message.author.id,
      toMe ? 1 : 0,
      receivedAt,
      JSON.stringify(data),
    )
  }

  const applyToMessages = ({ t, d }: GatewayDispatch, receivedAt: string) => {
    switch (t) {
      case 'MESSAGE_CREATE':
        recordMessage(d, receivedAt)
        return
      case 'MESSAGE_UPDATE':
        patchMessage.run(JSON.stringify(d), MessageUpdateSchema.parse(d).id)
        return
      case 'MESSAGE_DELETE':
        markDeleted.run(MessageDeleteSchema.parse(d).id)
        return
      case 'MESSAGE_DELETE_BULK':
        for (const id of MessageDeleteBulkSchema.parse(d).ids) markDeleted.run(id)
        return
    }
  }

  const record = (event: GatewayDispatch, receivedAt: string) => {
    if (event.t === 'READY') {
      const ready = ReadySchema.parse(event.d)
      setValue.run('user_id', ready.user.id)
      setValue.run('session_id', ready.session_id)
    }
    applyToMessages(event, receivedAt)
    if (UNSTORED_EVENTS.has(event.t)) return
    const location = LocationSchema.safeParse(event.d)
    insertEvent.run(
      event.t,
      receivedAt,
      (location.success && location.data.guild_id) || null,
      (location.success && location.data.channel_id) || null,
      JSON.stringify(event.d),
    )
  }

  /**
   * Records that the daemon still runs. A daemon that is killed cannot record
   * that it stopped, so readers take a long silence for a stop instead.
   */
  const markAlive = (at: string) => {
    setValue.run('alive_at', at)
  }

  /** Records how the connection is doing, for `discord_gateway_status` to report. */
  const setStatus = (status: GatewayStatus, at: string, detail = '') => {
    setValue.run('status', status)
    setValue.run('status_at', at)
    setValue.run('status_detail', detail)
    markAlive(at)
  }

  /** Deletes events and messages received before `before`, an ISO timestamp. */
  const prune = (before: string) => {
    pruneEvents.run(before)
    const { value } = readLastMessageCursor.get() as { value: number }
    setValue.run(LAST_MESSAGE_CURSOR, String(value))
    pruneMessages.run(before)
  }

  return { record, markAlive, setStatus, prune }
}
