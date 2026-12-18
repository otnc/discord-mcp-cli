import { describe, expect, it } from 'vitest'
import { secChUa } from './sec-ch-ua'

describe('secChUa', () => {
  // The values these Chrome releases sent, one for each greased version and four of the six orders.
  it.each([
    [120, '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"'],
    [124, '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"'],
    [131, '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"'],
    [133, '"Not(A:Brand";v="99", "Google Chrome";v="133", "Chromium";v="133"'],
  ])('matches what Chrome %i sends', (major, expected) => {
    expect(secChUa(major)).toBe(expected)
  })
})
