import desktopUserAgents from 'top-user-agents/desktop'
import { createHeartbeatSessionId } from './create-heartbeat-session-id'
import { createUserClientHeaders } from './create-user-client-headers'
import { fetchChromeMajorVersion } from './fetch-chrome-major-version'
import { fetchClientBuildNumber } from './fetch-client-build-number'
import { launchSignatureFrom } from './launch-signature-from'
import { newestListedChromeMajorVersion } from './newest-listed-chrome-major-version'

const LOOKUP_TIMEOUT_MS = 5000

/**
 * Looks up the current client build number and Chrome version in parallel,
 * and returns a function that builds the user client headers and super
 * properties from them. Call it for each request or Identify: the heartbeat
 * session ID in them changes every 30 minutes, as in the web client.
 * A failed lookup does not reject: the build number is left out,
 * or the Chrome version falls back to the newest one in the installed
 * `top-user-agents` list, and the reason is listed in `warnings` for the caller to report.
 *
 * @example
 * const { userClientHeaders, warnings } = await resolveUserClientHeaders(fetch)
 * for (const warning of warnings) console.error(warning)
 * const { headers, superProperties } = userClientHeaders()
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
  const clientLaunchId = crypto.randomUUID()
  const launchSignature = launchSignatureFrom(crypto.randomUUID())
  const heartbeatSessionId = createHeartbeatSessionId()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const userClientHeaders = () =>
    createUserClientHeaders({
      clientBuildNumber: buildNumber.status === 'fulfilled' ? buildNumber.value : undefined,
      chromeMajorVersion,
      launchIds: {
        clientLaunchId,
        launchSignature,
        clientHeartbeatSessionId: heartbeatSessionId(),
      },
      timeZone,
    })
  return { userClientHeaders, warnings }
}
