const BUILD_NUMBER = /"BUILD_NUMBER":\s*"(\d+)"/

/**
 * Opens the Discord login page, as the web client does when it starts, and
 * returns the client build number its global environment embeds and the
 * cookies it sets, such as Cloudflare's `__dcfduid`, joined into a `Cookie`
 * header value. `cookie` is undefined when the page sets none.
 *
 * Rejects when the page cannot be fetched or no longer embeds the build number.
 *
 * @example
 * await fetchLoginPage(fetch, AbortSignal.timeout(5000))
 * // => { clientBuildNumber: 684718, cookie: '__dcfduid=...; __sdcfduid=...' }
 */
export const fetchLoginPage = async (fetch: typeof globalThis.fetch, signal?: AbortSignal) => {
  const response = await fetch('https://discord.com/login', { signal })
  if (!response.ok) throw new Error(`discord.com/login answered ${response.status}`)
  const match = BUILD_NUMBER.exec(await response.text())
  if (!match) throw new Error('discord.com/login no longer embeds BUILD_NUMBER')
  // Only `name=value` goes back to the server; the attributes after it are for the browser.
  const cookies = response.headers.getSetCookie().map((setCookie) => setCookie.split(';')[0].trim())
  return {
    clientBuildNumber: Number(match[1]),
    cookie: cookies.length === 0 ? undefined : cookies.join('; '),
  }
}
