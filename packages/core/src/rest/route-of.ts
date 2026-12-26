const TOKEN_RESOURCES = new Set(['webhooks', 'interactions'])
const MAJOR_RESOURCES = new Set(['channels', 'guilds', 'webhooks'])

/**
 * A short, stable fingerprint of a token (cyrb53). Discord splits webhook
 * buckets by webhook ID and token together, so requests carrying different
 * tokens must not share a bucket, but the token itself must stay out of
 * anything that can be logged. A collision only makes two tokens share a
 * bucket, as they did before.
 */
const fingerprint = (token: string) => {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < token.length; i++) {
    const ch = token.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * Derives the rate limit identity of a request. Discord shares a bucket among
 * requests that differ only in minor IDs, but splits it by the top-level
 * channel, guild or webhook, so those major IDs stay in the key. Webhook and
 * interaction routes are split by token as well: `major` then carries a
 * fingerprint of the token, never the token itself.
 *
 * Webhook and interaction tokens, gift codes and reaction emoji are masked, so
 * the key is safe to log.
 *
 * @example
 * routeOf('GET', '/channels/1/messages/2?limit=5')
 * // => { key: 'GET /channels/1/messages/:id', major: 'channels/1' }
 */
export const routeOf = (method: string, path: string) => {
  const segments = path.split('?')[0].split('/').filter(Boolean)
  const masked = segments.map((segment, index) => {
    const previous = segments[index - 1]
    if (previous === 'reactions') return ':reaction'
    if (previous === 'gift-codes') return ':code'
    if (index === 2 && TOKEN_RESOURCES.has(segments[0])) return ':token'
    if (!/^\d+$/.test(segment)) return segment
    return index === 1 && MAJOR_RESOURCES.has(segments[0]) ? segment : ':id'
  })
  const token =
    TOKEN_RESOURCES.has(segments[0]) && segments[1] && segments[2]
      ? `/${fingerprint(segments[2])}`
      : ''
  const major =
    (MAJOR_RESOURCES.has(segments[0]) || segments[0] === 'interactions') && segments[1]
      ? `${segments[0]}/${segments[1]}${token}`
      : ''
  return { key: `${method.toUpperCase()} /${masked.join('/')}`, major }
}
