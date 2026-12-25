import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { GATEWAY_ALIVE_INTERVAL_MS, LAST_MESSAGE_CURSOR } from './create-gateway-store-writer'

const SILENT_DAEMON_MS = 3 * GATEWAY_ALIVE_INTERVAL_MS

export type MessageQuery = {
  channelId?: string
  guildId?: string
  /** Only DMs, mentions of the account and replies to it, written by others. */
  toMe?: boolean
  includeDeleted?: boolean
  /** A `cursor` from an earlier read: only messages stored after it, oldest first. */
  after?: number
  limit: number
}

export type EventQuery = {
  types?: readonly string[]
  guildId?: string
  channelId?: string
  /** A `cursor` from an earlier read: only events stored after it, oldest first. */
  after?: number
  limit: number
}

type Filter = { sql: string; params: SQLInputValue[] }

const where = (filters: readonly (Filter | false | undefined)[]) => {
  const active = filters.filter((filter): filter is Filter => Boolean(filter))
  return {
    sql: active.length === 0 ? '' : `WHERE ${active.map(({ sql }) => sql).join(' AND ')}`,
    params: active.flatMap(({ params }) => params),
  }
}

/**
 * Reads what the Gateway daemon stored. Without `after`, a read returns the
 * newest `limit` rows; with it, the rows stored since, so passing back the
 * returned `cursor` reads only what is new. Rows always come oldest first.
 *
 * @example
 * const store = createGatewayStoreReader(new DatabaseSync(path, { readOnly: true }))
 * const { messages, cursor } = store.messages({ toMe: true, limit: 20 })
 * store.messages({ toMe: true, after: cursor, limit: 20 }) // only newer ones
 */
export const createGatewayStoreReader = (db: DatabaseSync) => {
  const page = <Row extends { cursor: number }>(
    table: string,
    columns: string,
    filter: ReturnType<typeof where>,
    after: number | undefined,
    limit: number,
  ) => {
    const cursorFilter = after === undefined ? '' : `${filter.sql ? 'AND' : 'WHERE'} rowid > ?`
    const order = after === undefined ? 'DESC' : 'ASC'
    const rows = db
      .prepare(
        `SELECT rowid AS cursor, ${columns} FROM ${table} ${filter.sql} ${cursorFilter} ORDER BY rowid ${order} LIMIT ?`,
      )
      .all(...filter.params, ...(after === undefined ? [] : [after]), limit) as Row[]
    const oldestFirst = after === undefined ? rows.reverse() : rows
    return { rows: oldestFirst, cursor: oldestFirst.at(-1)?.cursor ?? after ?? 0 }
  }

  const messages = (query: MessageQuery) => {
    const { rows, cursor } = page<{ cursor: number; deleted: number; data: string }>(
      'messages',
      'deleted, data',
      where([
        query.channelId !== undefined && { sql: 'channel_id = ?', params: [query.channelId] },
        query.guildId !== undefined && { sql: 'guild_id = ?', params: [query.guildId] },
        query.toMe === true && { sql: 'to_me = 1', params: [] },
        query.includeDeleted !== true && { sql: 'deleted = 0', params: [] },
      ]),
      query.after,
      query.limit,
    )
    return {
      messages: rows.map(({ deleted, data }) => {
        const message = JSON.parse(data) as Record<string, unknown>
        return deleted === 1 ? { ...message, deleted: true } : message
      }),
      cursor,
    }
  }

  const events = (query: EventQuery) => {
    const { rows, cursor } = page<{
      cursor: number
      type: string
      received_at: string
      data: string
    }>(
      'events',
      'type, received_at, data',
      where([
        query.types !== undefined &&
          query.types.length > 0 && {
            sql: `type IN (${query.types.map(() => '?').join(', ')})`,
            params: [...query.types],
          },
        query.guildId !== undefined && { sql: 'guild_id = ?', params: [query.guildId] },
        query.channelId !== undefined && { sql: 'channel_id = ?', params: [query.channelId] },
      ]),
      query.after,
      query.limit,
    )
    return {
      events: rows.map(({ type, received_at, data }) => ({
        type,
        received_at,
        data: JSON.parse(data) as unknown,
      })),
      cursor,
    }
  }

  /**
   * What the daemon last recorded about its connection, as of `now`; `{}`
   * before it first connects. A daemon that has not recorded a stop and
   * has not marked itself alive for 90 seconds is reported as stopped.
   */
  const session = (now: Date) => {
    const values = Object.fromEntries(
      (
        db.prepare('SELECT key, value FROM session WHERE key != ?').all(LAST_MESSAGE_CURSOR) as {
          key: string
          value: string
        }[]
      ).map(({ key, value }) => [key, value]),
    ) as Partial<
      Record<
        'user_id' | 'session_id' | 'status' | 'status_at' | 'status_detail' | 'alive_at',
        string
      >
    >
    const running = values.status !== undefined && values.status !== 'stopped'
    const silent =
      values.alive_at === undefined ||
      now.getTime() - Date.parse(values.alive_at) > SILENT_DAEMON_MS
    return running && silent
      ? {
          ...values,
          status: 'stopped',
          status_detail: `The daemon has not written since ${values.alive_at}; it exited without recording why`,
        }
      : values
  }

  return { messages, events, session }
}

export type GatewayStoreReader = ReturnType<typeof createGatewayStoreReader>
