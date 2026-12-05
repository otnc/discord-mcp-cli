const WINDOWS_CHROME =
  /^Mozilla\/5\.0 \(Windows NT [^)]+\) .* Chrome\/(\d+)\.0\.0\.0 Safari\/537\.36$/

/**
 * Returns the newest Chrome major version among the Windows Chrome entries of
 * a user agent list, such as the one `top-user-agents` publishes. Edge and
 * Opera user agents, which also contain `Chrome/`, are not counted.
 *
 * Throws when the list has no Windows Chrome user agent.
 *
 * @example
 * newestListedChromeMajorVersion(desktopUserAgents) // => 158
 */
export const newestListedChromeMajorVersion = (userAgents: readonly string[]) => {
  const majors = userAgents.flatMap((userAgent) => {
    const match = WINDOWS_CHROME.exec(userAgent)
    return match ? [Number(match[1])] : []
  })
  if (majors.length === 0) throw new Error('The user agent list has no Windows Chrome entry')
  return Math.max(...majors)
}
