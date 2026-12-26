import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCircuitBreaker } from './circuit-breaker'
import { CircuitOpenError } from './errors'

describe('createCircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['code 0', 0],
    ['no error code', undefined],
  ])('opens on the first 401 with %s, which rejects the token', (_, code) => {
    const breaker = createCircuitBreaker()
    breaker.record(200, null)
    breaker.assertClosed()
    breaker.record(401, null, code)
    expect(() => breaker.assertClosed()).toThrow(CircuitOpenError)
    expect(() => breaker.assertClosed()).toThrow(/401/)
  })

  it('counts a 401 with another code, which refuses one route, toward the limit', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(401, null, 50001)
    expect(() => breaker.assertClosed()).not.toThrow()
    breaker.record(401, null, 50001)
    expect(() => breaker.assertClosed()).toThrow(/2 requests were rejected/)
  })

  it('opens when 403 and 429 responses reach the limit', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 3 })
    breaker.record(403, null)
    breaker.record(429, 'user')
    expect(() => breaker.assertClosed()).not.toThrow()
    breaker.record(429, 'global')
    expect(() => breaker.assertClosed()).toThrow(/3 requests were rejected/)
  })

  it('does not count shared 429s or other errors', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(429, 'shared')
    breaker.record(429, 'shared')
    breaker.record(404, null)
    breaker.record(500, null)
    breaker.record(403, null)
    expect(() => breaker.assertClosed()).not.toThrow()
  })

  it('forgets rejections older than ten minutes', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(403, null)
    vi.advanceTimersByTime(10 * 60 * 1000)
    breaker.record(403, null)
    expect(() => breaker.assertClosed()).not.toThrow()
  })

  it('closes again once the rejections that opened it leave the window', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(403, null)
    vi.advanceTimersByTime(60 * 1000)
    breaker.record(429, 'user')
    expect(() => breaker.assertClosed()).toThrow(CircuitOpenError)
    // Nine minutes after the second rejection the first has left the window,
    // so only one rejection remains and the circuit closes again.
    vi.advanceTimersByTime(9 * 60 * 1000)
    expect(() => breaker.assertClosed()).not.toThrow()
    // A fresh rejection inside the window opens it again.
    breaker.record(403, null)
    expect(() => breaker.assertClosed()).toThrow(CircuitOpenError)
  })

  it('stays open for a rejected token after the window moves on', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(403, null)
    breaker.record(401, null, 0)
    vi.advanceTimersByTime(11 * 60 * 1000)
    expect(() => breaker.assertClosed()).toThrow(/401/)
  })

  it('counts a rejection one millisecond inside the window', () => {
    const breaker = createCircuitBreaker({ invalidRequestLimit: 2 })
    breaker.record(403, null)
    vi.advanceTimersByTime(10 * 60 * 1000 - 1)
    breaker.record(403, null)
    expect(() => breaker.assertClosed()).toThrow(CircuitOpenError)
  })
})
