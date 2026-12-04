import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGatewayStoreReader } from '../gateway-store/create-gateway-store-reader'
import { createGatewayStoreWriter } from '../gateway-store/create-gateway-store-writer'
import type { RestClient } from '../rest/rest-client'
import { createInteraction } from './create-interaction'

const AT = '2026-12-01T00:00:00.000Z'
const options = {
  type: 3 as const,
  applicationId: '300',
  guildId: '20',
  channelId: '10',
  messageId: '40',
  messageFlags: 0,
  data: { component_type: 2, custom_id: 'confirm' },
}

type Daemon = 'connected' | 'never connected' | 'connecting' | 'reconnecting' | 'stopped' | 'silent'

const setUp = (daemon: Daemon = 'connected') => {
  const db = new DatabaseSync(':memory:')
  const writer = createGatewayStoreWriter(db)
  if (daemon !== 'never connected') {
    writer.record({ t: 'READY', s: 1, d: { session_id: 'session-1', user: { id: '100' } } }, AT)
    const now = Date.now()
    switch (daemon) {
      case 'connected':
      case 'connecting':
      case 'reconnecting':
      case 'stopped':
        writer.setStatus(daemon, new Date(now).toISOString())
        break
      case 'silent':
        writer.setStatus('connected', new Date(now - 120_000).toISOString())
        break
    }
  }
  // An outcome of an earlier interaction, which must not be taken for this one.
  writer.record(
    { t: 'INTERACTION_FAILURE', s: 2, d: { id: '1', nonce: 'old', reason_code: 2 } },
    AT,
  )
  const bodies: { nonce: string; [key: string]: unknown }[] = []
  const answerWith = (...events: { t: string; d: (nonce: string) => object }[]) => {
    const request = vi.fn(async (_method: string, _path: string, { body }: { body: never }) => {
      bodies.push(body)
      // Another interaction's outcome arrives first, and must not be taken for this one.
      writer.record({ t: 'INTERACTION_FAILURE', s: 3, d: { id: '2', nonce: 'other' } }, AT)
      for (const event of events) {
        writer.record({ t: event.t, s: 3, d: event.d((body as { nonce: string }).nonce) }, AT)
      }
    })
    return { request } as unknown as RestClient
  }
  return { store: createGatewayStoreReader(db), bodies, answerWith }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createInteraction', () => {
  it('names the daemon session and a fresh nonce, and reports success from the Gateway', async () => {
    const { store, bodies, answerWith } = setUp()
    const rest = answerWith({ t: 'INTERACTION_SUCCESS', d: (nonce) => ({ id: '900', nonce }) })
    await expect(createInteraction(rest, store, options)).resolves.toEqual({
      outcome: 'succeeded',
      interaction_id: '900',
    })
    expect(bodies).toEqual([
      {
        type: 3,
        application_id: '300',
        guild_id: '20',
        channel_id: '10',
        message_id: '40',
        message_flags: 0,
        session_id: 'session-1',
        nonce: expect.stringMatching(/^\d{17,20}$/),
        data: { component_type: 2, custom_id: 'confirm' },
      },
    ])
  })

  const modal = (nonce: string) => ({
    id: '900',
    channel_id: '10',
    custom_id: 'feedback',
    title: 'Feedback',
    application: { id: '300', name: 'Bot' },
    components: [{ type: 18, label: 'Text', component: { type: 4, custom_id: 'text' } }],
    nonce,
  })
  const expectedModal = {
    id: '900',
    custom_id: 'feedback',
    title: 'Feedback',
    application_id: '300',
    components: [{ type: 18, label: 'Text', component: { type: 4, custom_id: 'text' } }],
  }

  it.each([
    ['before', ['INTERACTION_MODAL_CREATE', 'INTERACTION_SUCCESS']],
    ['after', ['INTERACTION_SUCCESS', 'INTERACTION_MODAL_CREATE']],
  ])('reports the modal the bot opened, arriving %s the success', async (_, order) => {
    const { store, answerWith } = setUp()
    const rest = answerWith(
      ...order.map((t) => ({
        t,
        d: t === 'INTERACTION_SUCCESS' ? (nonce: string) => ({ id: '900', nonce }) : modal,
      })),
    )
    await expect(createInteraction(rest, store, options)).resolves.toEqual({
      outcome: 'succeeded',
      interaction_id: '900',
      modal: expectedModal,
    })
  })

  it('returns the choices a bot offers for autocomplete', async () => {
    const { store, answerWith } = setUp()
    const rest = answerWith({
      t: 'APPLICATION_COMMAND_AUTOCOMPLETE_RESPONSE',
      d: (nonce) => ({ choices: [{ name: 'Tokyo', value: 'tokyo' }], nonce }),
    })
    await expect(createInteraction(rest, store, { ...options, type: 4 })).resolves.toEqual({
      outcome: 'succeeded',
      choices: [{ name: 'Tokyo', value: 'tokyo' }],
    })
  })

  it('reports a failure with its reason code', async () => {
    const { store, answerWith } = setUp()
    const rest = answerWith({
      t: 'INTERACTION_FAILURE',
      d: (nonce) => ({ id: '900', nonce, reason_code: 2 }),
    })
    await expect(createInteraction(rest, store, options)).resolves.toEqual({
      outcome: 'failed',
      interaction_id: '900',
      reason_code: 2,
    })
  })

  it('gives up waiting after 10 seconds without an outcome', async () => {
    vi.useFakeTimers()
    const { store, answerWith } = setUp()
    const result = createInteraction(answerWith(), store, options)
    await vi.advanceTimersByTimeAsync(9_750)
    await expect(Promise.race([result, 'pending'])).resolves.toBe('pending')
    await vi.advanceTimersByTimeAsync(250)
    await expect(result).resolves.toEqual({ outcome: 'unknown' })
  })

  it('refuses to send before the daemon has a session', async () => {
    const { store, bodies, answerWith } = setUp('never connected')
    await expect(createInteraction(answerWith(), store, options)).rejects.toThrow(
      /Gateway daemon has not connected/,
    )
    expect(bodies).toEqual([])
  })

  // Discord rejects a session that is gone, so sending would only wait 10 seconds for nothing.
  it.each([
    // A restarted daemon still holds the session of the run before it until READY.
    ['connecting', 'connecting'],
    ['reconnecting', 'reconnecting'],
    ['stopped', 'stopped'],
    ['silent', 'stopped'],
  ] as const)('refuses to send while the daemon is %s', async (daemon, status) => {
    const { store, bodies, answerWith } = setUp(daemon)
    await expect(createInteraction(answerWith(), store, options)).rejects.toThrow(
      `The Gateway daemon is ${status}`,
    )
    expect(bodies).toEqual([])
  })
})
