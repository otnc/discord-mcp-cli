import { z } from 'zod'

const VersionHistorySchema = z.object({
  versions: z.array(z.object({ version: z.string().regex(/^\d+\./) })).min(1),
})

/**
 * Asks Google's version history API for the newest stable Chrome on Windows
 * and returns its major version.
 *
 * Rejects when the API cannot be reached or answers in an unexpected shape.
 *
 * @example
 * await fetchChromeMajorVersion(fetch, AbortSignal.timeout(5000)) // => 159
 */
export const fetchChromeMajorVersion = async (
  fetch: typeof globalThis.fetch,
  signal?: AbortSignal,
) => {
  const response = await fetch(
    'https://versionhistory.googleapis.com/v1/chrome/platforms/win/channels/stable/versions?pageSize=1',
    { signal },
  )
  if (!response.ok) throw new Error(`Chrome version history answered ${response.status}`)
  const { versions } = VersionHistorySchema.parse(await response.json())
  return Number.parseInt(versions[0].version, 10)
}
