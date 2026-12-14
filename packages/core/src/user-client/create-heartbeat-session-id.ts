const HEARTBEAT_SESSION_LIFETIME_MS = 30 * 60_000

export type HeartbeatSessionIdOptions = {
  now?: () => number
  randomUUID?: () => string
}

/**
 * Returns a function that gives the current `client_heartbeat_session_id`: a
 * random UUID that, as in the web client, is replaced 30 minutes after it was made.
 *
 * @example
 * const heartbeatSessionId = createHeartbeatSessionId()
 * heartbeatSessionId() // => '2fc3cabd-3ca0-4716-b399-496780c302d1', a new one after 30 minutes
 */
export const createHeartbeatSessionId = ({
  now = Date.now,
  randomUUID = () => crypto.randomUUID(),
}: HeartbeatSessionIdOptions = {}) => {
  let current = { id: randomUUID(), madeAt: now() }
  return () => {
    if (now() - current.madeAt >= HEARTBEAT_SESSION_LIFETIME_MS) {
      current = { id: randomUUID(), madeAt: now() }
    }
    return current.id
  }
}
