import { EventEmitter } from 'node:events'
import {
  type GatewayDispatch,
  GatewayPayloadSchema,
  HelloSchema,
  ReadySchema,
} from './gateway-payload'
import type { IdentifyPayload } from './identify-payload'

/** The part of a WebSocket the client uses, so tests can hand it a fake. */
export type GatewaySocket = {
  send(data: string): void
  close(code: number): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  addEventListener(type: 'close', listener: (event: { code: number }) => void): void
}

export type GatewayClientOptions = {
  /** Where a new session starts, such as `wss://gateway.discord.gg`. */
  url: string
  /** Gateway version, sent as `?v=`. */
  version: number
  /** Called for each Identify for its payload, so the properties of a user session stay current. Not called to resume. */
  identify: () => IdentifyPayload | Promise<IdentifyPayload>
  /** Called for each connection for the headers of its opening handshake, such as a user session's browser headers. */
  handshakeHeaders?: () => Record<string, string> | Promise<Record<string, string>>
  connect?: (url: string, headers: Record<string, string>) => GatewaySocket
  /** Source of the heartbeat jitter and reconnect delays; `Math.random` unless a test fixes it. */
  random?: () => number
}

export type GatewayEvents = {
  dispatch: [event: GatewayDispatch]
  /** The connection dropped and the client opens a new one after `delayMs`. */
  reconnecting: [reason: string, delayMs: number]
  /** Reconnecting would not help, such as for a rejected token. The client has stopped. */
  error: [error: Error]
}

const OPCODE = {
  DISPATCH: 0,
  HEARTBEAT: 1,
  IDENTIFY: 2,
  RESUME: 6,
  RECONNECT: 7,
  INVALID_SESSION: 9,
  HELLO: 10,
  HEARTBEAT_ACK: 11,
} as const

// Any code but 1000 and 1001 keeps the session resumable.
const RESUMABLE_CLOSE = 4000
const MAX_RECONNECT_DELAY_MS = 60_000
// Covers the opening handshake too. Heartbeats only watch the connection after Hello.
const HELLO_TIMEOUT_MS = 30_000

const closeAction = (code: number) => {
  switch (code) {
    case 4004:
      return { kind: 'stop', reason: 'Discord rejected the token (4004 Authentication failed).' }
    case 4010:
    case 4011:
      return {
        kind: 'stop',
        reason: `Discord requires sharding for this bot (${code}), which discord-cli does not do.`,
      }
    case 4012:
      return { kind: 'stop', reason: 'Discord does not support this Gateway version (4012).' }
    case 4013:
      return { kind: 'stop', reason: 'Discord rejected the intents as invalid (4013).' }
    case 4014:
      return {
        kind: 'stop',
        reason:
          'Discord refused a privileged intent (4014 Disallowed intents). Switch it on for the bot in the Developer Portal, such as Message Content Intent, or leave it out of the intents.',
      }
    case 4015:
      return {
        kind: 'stop',
        reason: 'The account has too many Gateway sessions open (4015). Close some clients first.',
      }
    case 1000:
    case 1001:
    case 4007:
    case 4009:
      return { kind: 'identify' }
    default:
      return { kind: 'resume' }
  }
}

const withQuery = (base: string, version: number) => {
  const url = new URL(base)
  url.searchParams.set('v', String(version))
  url.searchParams.set('encoding', 'json')
  return url.href
}

/**
 * Keeps a Gateway session open: it identifies, heartbeats, and on a dropped
 * connection reconnects with backoff, resuming the session where Discord
 * allows. Every dispatched event, `READY` and `RESUMED` included, is emitted
 * as `dispatch`. A close that reconnecting cannot fix emits `error` and stops,
 * so listen for `error`.
 *
 * @example
 * const gateway = createGatewayClient({ url: 'wss://gateway.discord.gg', version: 10, identify: () => identify })
 * gateway.events.on('dispatch', ({ t, d }) => console.log(t, d))
 * gateway.events.on('error', (error) => { console.error(error.message); process.exitCode = 1 })
 * gateway.open()
 */
export const createGatewayClient = ({
  url,
  version,
  identify,
  handshakeHeaders = () => ({}),
  // Node's WebSocket (undici) takes headers beside the protocols; browsers' does not.
  connect = (target, headers) => new WebSocket(target, { headers }),
  random = Math.random,
}: GatewayClientOptions) => {
  const events = new EventEmitter<GatewayEvents>()
  let socket: GatewaySocket | undefined
  let session: { id: string; resumeUrl: string; token: string } | undefined
  let identifiedToken: string | undefined
  let seq: number | null = null
  let helloTimer: ReturnType<typeof setTimeout> | undefined
  let heartbeatTimer: ReturnType<typeof setTimeout> | undefined
  let reopenTimer: ReturnType<typeof setTimeout> | undefined
  let acknowledged = true
  let failedAttempts = 0
  let stopped = false

  const send = (op: number, d: unknown) => socket?.send(JSON.stringify({ op, d }))

  const sendIdentify = async (target: GatewaySocket) => {
    const payload = await identify()
    if (target !== socket) return
    identifiedToken = payload.token
    send(OPCODE.IDENTIFY, payload)
  }

  const stopConnectionTimers = () => {
    clearTimeout(helloTimer)
    clearTimeout(heartbeatTimer)
  }

  const startHeartbeat = (intervalMs: number) => {
    acknowledged = true
    const beat = (delayMs: number) => {
      heartbeatTimer = setTimeout(() => {
        if (!acknowledged) {
          reconnect('Discord did not acknowledge the last heartbeat')
          return
        }
        acknowledged = false
        send(OPCODE.HEARTBEAT, seq)
        beat(intervalMs)
      }, delayMs)
    }
    beat(intervalMs * random())
  }

  const backoffMs = () => {
    failedAttempts += 1
    return Math.min(1000 * 2 ** (failedAttempts - 1), MAX_RECONNECT_DELAY_MS)
  }

  const reopenAfter = (reason: string, delayMs: number) => {
    events.emit('reconnecting', reason, delayMs)
    reopenTimer = setTimeout(open, delayMs)
  }

  const reconnect = (reason: string, delayMs = backoffMs()) => {
    stopConnectionTimers()
    const closing = socket
    socket = undefined
    closing?.close(RESUMABLE_CLOSE)
    reopenAfter(reason, delayMs)
  }

  const handle = (raw: unknown, from: GatewaySocket) => {
    const payload = GatewayPayloadSchema.parse(JSON.parse(String(raw)))
    switch (payload.op) {
      case OPCODE.HELLO:
        clearTimeout(helloTimer)
        startHeartbeat(HelloSchema.parse(payload.d).heartbeat_interval)
        if (session) send(OPCODE.RESUME, { token: session.token, session_id: session.id, seq })
        else {
          sendIdentify(from).catch((error: Error) => {
            if (from === socket) reconnect(`Could not build the Identify: ${error.message}`)
          })
        }
        return
      case OPCODE.HEARTBEAT_ACK:
        acknowledged = true
        return
      case OPCODE.HEARTBEAT:
        send(OPCODE.HEARTBEAT, seq)
        return
      case OPCODE.RECONNECT:
        reconnect('Discord asked to reconnect')
        return
      case OPCODE.INVALID_SESSION:
        if (payload.d !== true) {
          session = undefined
          seq = null
        }
        // Discord asks for a wait of 1 to 5 seconds before identifying again.
        reconnect('Discord invalidated the session', 1000 + random() * 4000)
        return
      case OPCODE.DISPATCH: {
        if (payload.s != null) seq = payload.s
        if (payload.t === 'READY') {
          const ready = ReadySchema.parse(payload.d)
          if (identifiedToken === undefined) throw new Error('READY arrived before an Identify')
          session = {
            id: ready.session_id,
            resumeUrl: ready.resume_gateway_url,
            token: identifiedToken,
          }
        }
        if (payload.t === 'READY' || payload.t === 'RESUMED') failedAttempts = 0
        if (payload.t != null) events.emit('dispatch', { t: payload.t, s: seq ?? 0, d: payload.d })
        return
      }
    }
  }

  const onClose = (code: number) => {
    stopConnectionTimers()
    socket = undefined
    const action = closeAction(code)
    switch (action.kind) {
      case 'stop':
        stopped = true
        events.emit('error', new Error(action.reason))
        return
      case 'identify':
        session = undefined
        seq = null
        reopenAfter(`Discord closed the connection with ${code}`, backoffMs())
        return
      case 'resume':
        reopenAfter(`Discord closed the connection with ${code}`, backoffMs())
        return
    }
  }

  const connectSocket = async () => {
    const headers = await handshakeHeaders()
    if (stopped) return
    const opened = connect(withQuery(session?.resumeUrl ?? url, version), headers)
    socket = opened
    helloTimer = setTimeout(
      () => reconnect('Discord did not say Hello after the connection was opened'),
      HELLO_TIMEOUT_MS,
    )
    // Events of a socket the client already gave up on are ignored.
    opened.addEventListener('message', ({ data }) => {
      if (opened !== socket) return
      try {
        handle(data, opened)
      } catch (error) {
        reconnect(`Discord sent a payload the client could not read: ${(error as Error).message}`)
      }
    })
    opened.addEventListener('close', ({ code }) => {
      if (opened === socket) onClose(code)
    })
  }

  const open = () => {
    if (stopped) return
    connectSocket().catch((error: Error) =>
      reopenAfter(`Could not prepare the connection: ${error.message}`, backoffMs()),
    )
  }

  /** Ends the session for good: Discord forgets it and the client does not reconnect. */
  const close = () => {
    stopped = true
    stopConnectionTimers()
    clearTimeout(reopenTimer)
    const closing = socket
    socket = undefined
    closing?.close(1000)
  }

  return { events, open, close }
}

export type GatewayClient = ReturnType<typeof createGatewayClient>
