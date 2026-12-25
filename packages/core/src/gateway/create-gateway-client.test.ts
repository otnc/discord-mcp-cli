import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createGatewayClient,
  type GatewayClientOptions,
  type GatewaySocket,
} from './create-gateway-client'

type FakeSocket = GatewaySocket & {
  url: string
  sent: { op: number; d: unknown }[]
  closedWith: number | undefined
  receive(payload: object): void
  receiveRaw(data: string): void
  closeFromServer(code: number): void
}

const fakeSocket = (url: string): FakeSocket => {
  const target = new EventTarget()
  const socket: FakeSocket = {
    url,
    sent: [],
    closedWith: undefined,
    send: (data) => socket.sent.push(JSON.parse(data)),
    close: (code) => {
      socket.closedWith = code
    },
    addEventListener: (type: string, listener: (event: never) => void) =>
      target.addEventListener(type, (event) => listener(event as never)),
    receive: (payload) => socket.receiveRaw(JSON.stringify(payload)),
    receiveRaw: (data) => target.dispatchEvent(Object.assign(new Event('message'), { data })),
    closeFromServer: (code) => target.dispatchEvent(Object.assign(new Event('close'), { code })),
  }
  return socket
}

const identify = {
  token: 'token',
  intents: 1,
  properties: { os: 'linux', browser: 'x', device: 'x' },
}
const HELLO = { op: 10, d: { heartbeat_interval: 1000 }, s: null, t: null }
const ready = (seq: number) => ({
  op: 0,
  s: seq,
  t: 'READY',
  d: { session_id: 'session', resume_gateway_url: 'wss://resume.discord.gg', user: { id: '1' } },
})

/** Lets the client finish the awaits a connection or an Identify starts. */
const settle = () => vi.advanceTimersByTimeAsync(0)

const start = async (options: Partial<GatewayClientOptions> = {}) => {
  const sockets: FakeSocket[] = []
  const handshakes: Record<string, string>[] = []
  const gateway = createGatewayClient({
    url: 'wss://gateway.discord.gg',
    version: 10,
    identify: () => identify,
    connect: (url, headers) => {
      const socket = fakeSocket(url)
      sockets.push(socket)
      handshakes.push(headers)
      return socket
    },
    random: () => 0.5,
    ...options,
  })
  const dispatched: unknown[] = []
  const errors: Error[] = []
  gateway.events.on('dispatch', (event) => dispatched.push(event))
  gateway.events.on('error', (error) => errors.push(error))
  gateway.open()
  await settle()
  const latest = () => sockets.at(-1) as FakeSocket
  return { gateway, sockets, handshakes, latest, dispatched, errors }
}

/** Starts a client and takes it through Hello and READY with sequence 5. */
const startSession = async (options: Partial<GatewayClientOptions> = {}) => {
  const started = await start(options)
  started.latest().receive(HELLO)
  await settle()
  started.latest().receive(ready(5))
  return started
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('createGatewayClient', () => {
  it('connects with the version and JSON encoding, then identifies after Hello', async () => {
    const { latest } = await start()
    expect(latest().url).toBe('wss://gateway.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    await settle()
    expect(latest().sent).toEqual([{ op: 2, d: identify }])
  })

  it('opens every connection with fresh handshake headers', async () => {
    const handshakeHeaders = vi.fn(async () => ({
      'User-Agent': `UA ${handshakeHeaders.mock.calls.length}`,
    }))
    const { latest, handshakes } = await startSession({ handshakeHeaders })
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(handshakes).toEqual([{ 'User-Agent': 'UA 1' }, { 'User-Agent': 'UA 2' }])
  })

  it('does not connect when closed while the handshake headers are being prepared', async () => {
    const { promise, resolve } = Promise.withResolvers<Record<string, string>>()
    const { gateway, sockets } = await start({ handshakeHeaders: () => promise })
    gateway.close()
    resolve({})
    await settle()
    expect(sockets).toEqual([])
  })

  it('identifies with what an async identify resolves to, and resumes with its token without asking again', async () => {
    const identifyAsync = vi.fn(async () => identify)
    const { latest } = await startSession({ identify: identifyAsync })
    expect(latest().sent[0]).toEqual({ op: 2, d: identify })
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1000)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent).toEqual([{ op: 6, d: { token: 'token', session_id: 'session', seq: 5 } }])
    expect(identifyAsync).toHaveBeenCalledTimes(1)
  })

  it('reconnects when the Identify cannot be built', async () => {
    const { latest, sockets } = await start({
      identify: async () => {
        throw new Error('lookup failed')
      },
    })
    latest().receive(HELLO)
    await settle()
    expect(latest().closedWith).toBe(4000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
  })

  it('heartbeats with the last sequence, first after a jittered part of the interval', async () => {
    const { latest } = await startSession()
    await vi.advanceTimersByTimeAsync(499)
    expect(latest().sent.filter(({ op }) => op === 1)).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 5 })
    latest().receive({ op: 11, d: null })
    latest().receive({ op: 0, s: 6, t: 'MESSAGE_CREATE', d: {} })
    await vi.advanceTimersByTimeAsync(1000)
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 6 })
  })

  it('gives up on a connection that never says Hello, and tries again', async () => {
    const { gateway, sockets, errors } = await start()
    const reconnecting = vi.fn()
    gateway.events.on('reconnecting', reconnecting)
    await vi.advanceTimersByTimeAsync(29_999)
    expect(reconnecting).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(reconnecting.mock.calls).toEqual([
      ['Discord did not say Hello after the connection was opened', 1000],
    ])
    expect(sockets[0]?.closedWith).toBe(4000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
    // The new connection gets the full time as well, and a longer delay after it.
    await vi.advanceTimersByTimeAsync(30_000)
    expect(reconnecting.mock.calls.at(-1)?.[1]).toBe(2000)
    expect(errors).toEqual([])
  })

  it('resumes the session when the connection to resume it never says Hello', async () => {
    const { latest, sockets } = await startSession()
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(30_000 + 2000)
    expect(sockets).toHaveLength(3)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent).toEqual([{ op: 6, d: { token: 'token', session_id: 'session', seq: 5 } }])
  })

  it('stops waiting for Hello once it arrives, the connection drops or the client is closed', async () => {
    const greeted = await start()
    greeted.latest().receive({ ...HELLO, d: { heartbeat_interval: 100_000 } })
    await vi.advanceTimersByTimeAsync(30_000)
    expect(greeted.sockets).toHaveLength(1)
    expect(greeted.latest().closedWith).toBeUndefined()

    const dropped = await start()
    dropped.latest().closeFromServer(4000)
    dropped.gateway.close()
    const closed = await start()
    closed.gateway.close()
    const reconnecting = vi.fn()
    dropped.gateway.events.on('reconnecting', reconnecting)
    closed.gateway.events.on('reconnecting', reconnecting)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(reconnecting).not.toHaveBeenCalled()
  })

  it('heartbeats at once when Discord asks for one', async () => {
    const { latest } = await startSession()
    latest().receive({ op: 1, d: null })
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 5 })
  })

  it('emits dispatched events with their sequence', async () => {
    const { latest, dispatched } = await startSession()
    latest().receive({ op: 0, s: 6, t: 'MESSAGE_CREATE', d: { id: '9' } })
    expect(dispatched.at(-1)).toEqual({ t: 'MESSAGE_CREATE', s: 6, d: { id: '9' } })
  })

  it('resumes on the resume URL after Discord drops the connection', async () => {
    const { latest, sockets } = await startSession()
    latest().closeFromServer(4000)
    expect(sockets).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(latest().url).toBe('wss://resume.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    await settle()
    expect(latest().sent).toEqual([{ op: 6, d: { token: 'token', session_id: 'session', seq: 5 } }])
  })

  it('closes a connection whose heartbeat went unacknowledged without ending the session, and resumes', async () => {
    const { latest, sockets } = await startSession()
    await vi.advanceTimersByTimeAsync(500)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets[0]?.closedWith).not.toBe(1000)
    expect(sockets[0]?.closedWith).not.toBe(1001)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent[0]?.op).toBe(6)
  })

  it('resumes when Discord asks to reconnect', async () => {
    const { latest, sockets } = await startSession()
    latest().receive({ op: 7, d: null })
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent[0]?.op).toBe(6)
  })

  it('identifies anew on the first URL after a session Discord will not resume', async () => {
    const { latest, sockets } = await startSession()
    latest().receive({ op: 9, d: false })
    await vi.advanceTimersByTimeAsync(2999)
    expect(sockets).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(latest().url).toBe('wss://gateway.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    await settle()
    expect(latest().sent).toEqual([{ op: 2, d: identify }])
  })

  it('resumes after an invalid session Discord marks resumable', async () => {
    const { latest } = await startSession()
    latest().receive({ op: 9, d: true })
    await vi.advanceTimersByTimeAsync(3000)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent[0]?.op).toBe(6)
  })

  it.each([4007, 4009])('identifies anew after close code %i', async (code) => {
    const { latest } = await startSession()
    latest().closeFromServer(code)
    await vi.advanceTimersByTimeAsync(1000)
    latest().receive(HELLO)
    await settle()
    expect(latest().sent[0]?.op).toBe(2)
  })

  it('backs off longer after each failed attempt and starts over after a session resumes', async () => {
    const { latest, sockets } = await startSession()
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1000)
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1999)
    expect(sockets).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(sockets).toHaveLength(3)
    latest().receive(HELLO)
    await settle()
    latest().receive({ op: 0, s: 6, t: 'RESUMED', d: {} })
    latest().closeFromServer(4000)
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(4)
  })

  it.each([
    [4004, 'rejected the token'],
    [4014, 'privileged intent'],
  ])('stops with an error after close code %i', async (code, reason) => {
    const { latest, sockets, errors } = await startSession()
    latest().closeFromServer(code)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(1)
    expect(errors.map(({ message }) => message)).toEqual([expect.stringContaining(reason)])
  })

  it('ignores what a connection it gave up on still sends', async () => {
    const { latest, sockets, dispatched } = await startSession()
    latest().receive({ op: 7, d: null })
    await vi.advanceTimersByTimeAsync(1000)
    latest().receive({ ...HELLO, d: { heartbeat_interval: 200_000 } })
    const count = dispatched.length
    sockets[0]?.receive({ op: 0, s: 9, t: 'MESSAGE_CREATE', d: {} })
    sockets[0]?.closeFromServer(4000)
    expect(dispatched).toHaveLength(count)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(2)
  })

  it('reconnects after a payload it cannot read', async () => {
    const { latest, sockets } = await startSession()
    latest().receiveRaw('not json')
    await vi.advanceTimersByTimeAsync(1000)
    expect(sockets).toHaveLength(2)
  })

  it('ends the session with 1000 on close and does not reconnect', async () => {
    const { gateway, latest, sockets } = await startSession()
    gateway.close()
    expect(latest().closedWith).toBe(1000)
    latest().closeFromServer(1000)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sockets).toHaveLength(1)
  })
})
