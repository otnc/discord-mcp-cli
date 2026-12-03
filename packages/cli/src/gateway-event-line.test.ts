import { describe, expect, it } from 'vitest'
import { gatewayEventLine } from './gateway-event-line'

describe('gatewayEventLine', () => {
  it('writes an event as one JSON line', () => {
    expect(gatewayEventLine({ t: 'MESSAGE_CREATE', s: 2, d: { id: '1', content: 'a\nb' } })).toBe(
      '{"t":"MESSAGE_CREATE","s":2,"d":{"id":"1","content":"a\\nb"}}\n',
    )
  })

  it('keeps only the session and user IDs of READY', () => {
    const line = gatewayEventLine({
      t: 'READY',
      s: 1,
      d: {
        session_id: 'session-1',
        user: { id: '100', email: 'me@example.com', phone: '+81' },
        analytics_token: 'secret',
        auth_token: 'secret',
      },
    })
    expect(JSON.parse(line)).toEqual({
      t: 'READY',
      s: 1,
      d: { session_id: 'session-1', user_id: '100' },
    })
  })
})
