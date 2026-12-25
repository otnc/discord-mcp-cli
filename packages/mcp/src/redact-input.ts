const CREDENTIAL_NAME = /(?:^|_)(?:tokens?|secret)$/
const DATA_URI = /^data:([^;,]+)[^,]*;base64,/
const TOKEN_IN_PATH = /^(\/(?:webhooks|interactions)\/\d+\/)[^/?]+/

const redactText = (text: string) => {
  const dataUri = DATA_URI.exec(text)
  if (dataUri === null) return text.replace(TOKEN_IN_PATH, '$1[redacted]')
  const base64 = text.slice(dataUri[0].length).replace(/=+$/, '')
  return `[${dataUri[1]} data, ${Math.floor((base64.length * 3) / 4)} bytes]`
}

const redact = (value: unknown): unknown => {
  if (typeof value === 'string') return redactText(value)
  if (Array.isArray(value)) return value.map(redact)
  if (typeof value !== 'object' || value === null) return value
  return redactInput(value as Record<string, unknown>)
}

/**
 * Copies a tool input for people and logs to read: the values of arguments named like a token or secret, at any depth, and the tokens in webhook and interaction paths become `[redacted]`, and files given as data URIs become their type and size.
 *
 * @example
 * redactInput({ user_id: '1', access_token: 'abc' })
 * // => { user_id: '1', access_token: '[redacted]' }
 */
export const redactInput = (input: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(input).map(([name, value]) => [
      name,
      value !== undefined && value !== null && CREDENTIAL_NAME.test(name)
        ? '[redacted]'
        : redact(value),
    ]),
  )
