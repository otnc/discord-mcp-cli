import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGatewayClient, type GatewaySocket } from './create-gateway-client'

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

const start = () => {
  const sockets: FakeSocket[] = []
  const gateway = createGatewayClient({
    url: 'wss://gateway.discord.gg',
    version: 10,
    identify: () => identify,
    connect: (url) => {
      const socket = fakeSocket(url)
      sockets.push(socket)
      return socket
    },
    random: () => 0.5,
  })
  const dispatched: unknown[] = []
  const errors: Error[] = []
  gateway.events.on('dispatch', (event) => dispatched.push(event))
  gateway.events.on('error', (error) => errors.push(error))
  gateway.open()
  const latest = () => sockets.at(-1) as FakeSocket
  return { gateway, sockets, latest, dispatched, errors }
}

/** Starts a client and takes it through Hello and READY with sequence 5. */
const startSession = () => {
  const started = start()
  started.latest().receive(HELLO)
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
  it('connects with the version and JSON encoding, then identifies after Hello', () => {
    const { latest } = start()
    expect(latest().url).toBe('wss://gateway.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    expect(latest().sent).toEqual([{ op: 2, d: identify }])
  })

  it('heartbeats with the last sequence, first after a jittered part of the interval', () => {
    const { latest } = startSession()
    vi.advanceTimersByTime(499)
    expect(latest().sent.filter(({ op }) => op === 1)).toEqual([])
    vi.advanceTimersByTime(1)
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 5 })
    latest().receive({ op: 11, d: null })
    latest().receive({ op: 0, s: 6, t: 'MESSAGE_CREATE', d: {} })
    vi.advanceTimersByTime(1000)
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 6 })
  })

  it('heartbeats at once when Discord asks for one', () => {
    const { latest } = startSession()
    latest().receive({ op: 1, d: null })
    expect(latest().sent.at(-1)).toEqual({ op: 1, d: 5 })
  })

  it('emits dispatched events with their sequence', () => {
    const { latest, dispatched } = startSession()
    latest().receive({ op: 0, s: 6, t: 'MESSAGE_CREATE', d: { id: '9' } })
    expect(dispatched.at(-1)).toEqual({ t: 'MESSAGE_CREATE', s: 6, d: { id: '9' } })
  })

  it('resumes on the resume URL after Discord drops the connection', () => {
    const { latest, sockets } = startSession()
    latest().closeFromServer(4000)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1000)
    expect(latest().url).toBe('wss://resume.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    expect(latest().sent).toEqual([{ op: 6, d: { token: 'token', session_id: 'session', seq: 5 } }])
  })

  it('closes a connection whose heartbeat went unacknowledged without ending the session, and resumes', () => {
    const { latest, sockets } = startSession()
    vi.advanceTimersByTime(500)
    vi.advanceTimersByTime(1000)
    expect(sockets[0]?.closedWith).not.toBe(1000)
    expect(sockets[0]?.closedWith).not.toBe(1001)
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
    latest().receive(HELLO)
    expect(latest().sent[0]?.op).toBe(6)
  })

  it('resumes when Discord asks to reconnect', () => {
    const { latest, sockets } = startSession()
    latest().receive({ op: 7, d: null })
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
    latest().receive(HELLO)
    expect(latest().sent[0]?.op).toBe(6)
  })

  it('identifies anew on the first URL after a session Discord will not resume', () => {
    const { latest, sockets } = startSession()
    latest().receive({ op: 9, d: false })
    vi.advanceTimersByTime(2999)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(latest().url).toBe('wss://gateway.discord.gg/?v=10&encoding=json')
    latest().receive(HELLO)
    expect(latest().sent).toEqual([{ op: 2, d: identify }])
  })

  it('resumes after an invalid session Discord marks resumable', () => {
    const { latest } = startSession()
    latest().receive({ op: 9, d: true })
    vi.advanceTimersByTime(3000)
    latest().receive(HELLO)
    expect(latest().sent[0]?.op).toBe(6)
  })

  it.each([4007, 4009])('identifies anew after close code %i', (code) => {
    const { latest } = startSession()
    latest().closeFromServer(code)
    vi.advanceTimersByTime(1000)
    latest().receive(HELLO)
    expect(latest().sent[0]?.op).toBe(2)
  })

  it('backs off longer after each failed attempt and starts over after a session resumes', () => {
    const { latest, sockets } = startSession()
    latest().closeFromServer(4000)
    vi.advanceTimersByTime(1000)
    latest().closeFromServer(4000)
    vi.advanceTimersByTime(1999)
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(3)
    latest().receive(HELLO)
    latest().receive({ op: 0, s: 6, t: 'RESUMED', d: {} })
    latest().closeFromServer(4000)
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(4)
  })

  it.each([
    [4004, 'rejected the token'],
    [4014, 'privileged intent'],
  ])('stops with an error after close code %i', (code, reason) => {
    const { latest, sockets, errors } = startSession()
    latest().closeFromServer(code)
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)
    expect(errors.map(({ message }) => message)).toEqual([expect.stringContaining(reason)])
  })

  it('ignores what a connection it gave up on still sends', () => {
    const { latest, sockets, dispatched } = startSession()
    latest().receive({ op: 7, d: null })
    vi.advanceTimersByTime(1000)
    const count = dispatched.length
    sockets[0]?.receive({ op: 0, s: 9, t: 'MESSAGE_CREATE', d: {} })
    sockets[0]?.closeFromServer(4000)
    expect(dispatched).toHaveLength(count)
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(2)
  })

  it('reconnects after a payload it cannot read', () => {
    const { latest, sockets } = startSession()
    latest().receiveRaw('not json')
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
  })

  it('ends the session with 1000 on close and does not reconnect', () => {
    const { gateway, latest, sockets } = startSession()
    gateway.close()
    expect(latest().closedWith).toBe(1000)
    latest().closeFromServer(1000)
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)
  })
})
