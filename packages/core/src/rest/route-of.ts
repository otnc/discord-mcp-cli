const MAJOR_RESOURCES = new Set(['channels', 'guilds', 'webhooks'])

/**
 * Derives the rate limit identity of a request. Discord shares a bucket among
 * requests that differ only in minor IDs, but splits it by the top-level
 * channel, guild or webhook, so those major IDs stay in the key.
 *
 * Webhook tokens and reaction emoji are masked, so the key is safe to log.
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
    if (index === 2 && segments[0] === 'webhooks') return ':token'
    if (!/^\d+$/.test(segment)) return segment
    return index === 1 && MAJOR_RESOURCES.has(segments[0]) ? segment : ':id'
  })
  const major =
    MAJOR_RESOURCES.has(segments[0]) && segments[1] ? `${segments[0]}/${segments[1]}` : ''
  return { key: `${method.toUpperCase()} /${masked.join('/')}`, major }
}
