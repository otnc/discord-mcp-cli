import { inspect } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createSecret } from './secret'

describe('createSecret', () => {
  const secret = createSecret('sup3r-secret')

  it.each([
    ['string interpolation', () => `${secret}`],
    ['String()', () => String(secret)],
    ['JSON.stringify', () => JSON.stringify({ secret })],
    ['util.inspect (console.log)', () => inspect({ secret })],
  ])('prints [redacted] through %s', (_, print) => {
    expect(print()).toContain('[redacted]')
    expect(print()).not.toContain('sup3r-secret')
  })

  it('returns the value from reveal()', () => {
    expect(secret.reveal()).toBe('sup3r-secret')
  })
})
