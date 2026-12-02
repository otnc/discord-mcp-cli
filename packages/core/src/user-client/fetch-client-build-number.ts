const BUILD_NUMBER = /"BUILD_NUMBER":\s*"(\d+)"/

/**
 * Reads the current web client build number from the global environment that
 * the Discord login page embeds, the same source the official web client uses.
 *
 * Rejects when the page cannot be fetched or no longer embeds the number.
 *
 * @example
 * await fetchClientBuildNumber(fetch, AbortSignal.timeout(5000)) // => 684718
 */
export const fetchClientBuildNumber = async (
  fetch: typeof globalThis.fetch,
  signal?: AbortSignal,
) => {
  const response = await fetch('https://discord.com/login', { signal })
  if (!response.ok) throw new Error(`discord.com/login answered ${response.status}`)
  const match = BUILD_NUMBER.exec(await response.text())
  if (!match) throw new Error('discord.com/login no longer embeds BUILD_NUMBER')
  return Number(match[1])
}
