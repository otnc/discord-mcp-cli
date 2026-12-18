import desktopUserAgents from 'top-user-agents/desktop'
import { createHeartbeatSessionId } from './create-heartbeat-session-id'
import { createUserClientHeaders } from './create-user-client-headers'
import { fetchChromeMajorVersion } from './fetch-chrome-major-version'
import { fetchLoginPage } from './fetch-login-page'
import { launchSignatureFrom } from './launch-signature-from'
import { newestListedChromeMajorVersion } from './newest-listed-chrome-major-version'

const LOOKUP_TIMEOUT_MS = 5000
const LOOKUP_LIFETIME_MS = 30 * 60_000

type ClientLookup = {
  clientBuildNumber: number | undefined
  cookie: string | undefined
  chromeMajorVersion: number
}

/**
 * Looks up the login page and the Chrome version in parallel. A failed part
 * keeps what `previous` had; on the first lookup the build number and cookies
 * are left out, and Chrome falls back to the installed `top-user-agents` list.
 */
const lookUpClient = async (fetch: typeof globalThis.fetch, previous?: ClientLookup) => {
  const [loginPage, chromeVersion] = await Promise.allSettled([
    fetchLoginPage(fetch, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)),
    fetchChromeMajorVersion(fetch, AbortSignal.timeout(LOOKUP_TIMEOUT_MS)),
  ])
  const lookup: ClientLookup = {
    ...(loginPage.status === 'fulfilled'
      ? loginPage.value
      : { clientBuildNumber: previous?.clientBuildNumber, cookie: previous?.cookie }),
    chromeMajorVersion:
      chromeVersion.status === 'fulfilled'
        ? chromeVersion.value
        : (previous?.chromeMajorVersion ?? newestListedChromeMajorVersion(desktopUserAgents)),
  }
  const warnings = [
    ...(loginPage.status === 'rejected'
      ? [`Sending requests without a client build number: ${loginPage.reason}`]
      : []),
    ...(chromeVersion.status === 'rejected'
      ? [`Using Chrome ${lookup.chromeMajorVersion} in the user agent: ${chromeVersion.reason}`]
      : []),
  ]
  return { lookup, warnings }
}

export type ResolveUserClientHeadersOptions = {
  now?: () => number
}

/**
 * Looks up the current client build number, login page cookies and Chrome
 * version, and returns a function that builds the user client headers, the
 * Gateway handshake headers and the super properties from them. Call it for
 * each request, Identify or connection: like the web client, it replaces the
 * heartbeat session ID every 30 minutes, and it looks the values up again once
 * they are 30 minutes old, with concurrent callers waiting on the same lookup.
 *
 * A failed lookup does not reject. On the first one the build number and
 * cookies are left out, or the Chrome version falls back to the newest one in
 * the installed `top-user-agents` list, and the reason is listed in `warnings`
 * for the caller to report. A later failed lookup keeps the values from before.
 *
 * @example
 * const { userClientHeaders, warnings } = await resolveUserClientHeaders(fetch)
 * for (const warning of warnings) console.error(warning)
 * const { headers, gatewayHeaders, superProperties } = await userClientHeaders()
 */
export const resolveUserClientHeaders = async (
  fetch: typeof globalThis.fetch,
  { now = Date.now }: ResolveUserClientHeadersOptions = {},
) => {
  const { lookup, warnings } = await lookUpClient(fetch)
  let current = { lookup, expiresAt: now() + LOOKUP_LIFETIME_MS }
  let refreshing: Promise<ClientLookup> | undefined
  const freshLookup = async () => {
    if (now() < current.expiresAt) return current.lookup
    refreshing ??= lookUpClient(fetch, current.lookup)
      .then(({ lookup }) => {
        current = { lookup, expiresAt: now() + LOOKUP_LIFETIME_MS }
        return lookup
      })
      .finally(() => {
        refreshing = undefined
      })
    return refreshing
  }

  const clientLaunchId = crypto.randomUUID()
  const launchSignature = launchSignatureFrom(crypto.randomUUID())
  const heartbeatSessionId = createHeartbeatSessionId({ now })
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const userClientHeaders = async () =>
    createUserClientHeaders({
      ...(await freshLookup()),
      launchIds: {
        clientLaunchId,
        launchSignature,
        clientHeartbeatSessionId: heartbeatSessionId(),
      },
      timeZone,
    })
  return { userClientHeaders, warnings }
}
