import desktopUserAgents from 'top-user-agents/desktop'
import { createUserClientHeaders } from './create-user-client-headers'
import { fetchChromeMajorVersion } from './fetch-chrome-major-version'
import { fetchClientBuildNumber } from './fetch-client-build-number'
import { newestListedChromeMajorVersion } from './newest-listed-chrome-major-version'

const LOOKUP_TIMEOUT_MS = 5000

/**
 * Looks up the current client build number and Chrome version in parallel,
 * and builds the user client headers and super properties from them.
 * A failed lookup does not reject: the build number is left out,
 * or the Chrome version falls back to the newest one in the installed
 * `top-user-agents` list, and the reason is listed in `warnings` for the caller to report.
 *
 * @example
 * const { headers, superProperties, warnings } = await resolveUserClientHeaders(fetch)
 * for (const warning of warnings) console.error(warning)
 */
export const resolveUserClientHeaders = async (fetch: typeof globalThis.fetch) => {
  const [buildNumber, chromeVersion] = await Promise.allSettled([
    fetchClientBuildNumber(fetch, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)),
    fetchChromeMajorVersion(fetch, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)),
  ])
  const chromeMajorVersion =
    chromeVersion.status === 'fulfilled'
      ? chromeVersion.value
      : newestListedChromeMajorVersion(desktopUserAgents)
  const warnings = [
    ...(buildNumber.status === 'rejected'
      ? [`Sending requests without a client build number: ${buildNumber.reason}`]
      : []),
    ...(chromeVersion.status === 'rejected'
      ? [`Using Chrome ${chromeMajorVersion} in the user agent: ${chromeVersion.reason}`]
      : []),
  ]
  const { headers, superProperties } = createUserClientHeaders({
    clientBuildNumber: buildNumber.status === 'fulfilled' ? buildNumber.value : undefined,
    chromeMajorVersion,
    launchIds: {
      clientLaunchId: crypto.randomUUID(),
      launchSignature: crypto.randomUUID(),
      clientHeartbeatSessionId: crypto.randomUUID(),
    },
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  return { headers, superProperties, warnings }
}
