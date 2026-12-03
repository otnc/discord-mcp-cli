const REDACTED = '[redacted]'
// The symbol node:util exports as inspect.custom, taken from the registry so
// this file runs where node:util is missing, such as Workers without nodejs_compat.
// Typed as symbol, not unique symbol, so declaration files can name the result.
const INSPECT_CUSTOM: symbol = Symbol.for('nodejs.util.inspect.custom')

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
  [INSPECT_CUSTOM]: () => REDACTED,
})

export type Secret = ReturnType<typeof createSecret>
