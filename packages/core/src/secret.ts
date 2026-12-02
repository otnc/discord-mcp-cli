import { inspect } from 'node:util'

const REDACTED = '[redacted]'

/**
 * Wraps a credential so that logging, string interpolation and JSON
 * serialization print `[redacted]`. Only `reveal()` returns the value.
 *
 * @example
 * const token = createSecret('abc')
 * `${token}` // => '[redacted]'
 * token.reveal() // => 'abc'
 */
export const createSecret = (value: string) => ({
  reveal: () => value,
  toString: () => REDACTED,
  toJSON: () => REDACTED,
  [inspect.custom]: () => REDACTED,
})

export type Secret = ReturnType<typeof createSecret>
