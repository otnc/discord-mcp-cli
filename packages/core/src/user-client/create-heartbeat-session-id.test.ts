import { describe, expect, it } from 'vitest'
import { createHeartbeatSessionId } from './create-heartbeat-session-id'

const MINUTE = 60_000

const setUp = () => {
  const clock = { now: 0 }
  const ids = ['first', 'second', 'third'].values()
  const heartbeatSessionId = createHeartbeatSessionId({
    now: () => clock.now,
    randomUUID: () => ids.next().value ?? 'exhausted',
  })
  return { clock, heartbeatSessionId }
}

describe('createHeartbeatSessionId', () => {
  it('keeps the same ID for 30 minutes', () => {
    const { clock, heartbeatSessionId } = setUp()
    expect(heartbeatSessionId()).toBe('first')
    clock.now = 30 * MINUTE - 1
    expect(heartbeatSessionId()).toBe('first')
  })

  it('makes a new ID once 30 minutes have passed since the last one was made', () => {
    const { clock, heartbeatSessionId } = setUp()
    heartbeatSessionId()
    clock.now = 30 * MINUTE
    expect(heartbeatSessionId()).toBe('second')
    clock.now = 60 * MINUTE - 1
    expect(heartbeatSessionId()).toBe('second')
    clock.now = 60 * MINUTE
    expect(heartbeatSessionId()).toBe('third')
  })
})
