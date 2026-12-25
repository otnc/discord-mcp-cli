import { bytesToBase64 } from '../settings-proto/base64'
import { secChUa } from './sec-ch-ua'

/**
 * IDs the web client puts in its super properties: random UUIDs, except the
 * launch signature (see `launchSignatureFrom`). The heartbeat session ID
 * changes every 30 minutes (see `createHeartbeatSessionId`), the others once per launch.
 */
export type ClientLaunchIds = {
  clientLaunchId: string
  launchSignature: string
  clientHeartbeatSessionId: string
}

export type UserClientHeadersOptions = {
  chromeMajorVersion: number
  /** Omitted from `X-Super-Properties` when undefined. */
  clientBuildNumber: number | undefined
  launchIds: ClientLaunchIds
  /** IANA time zone sent as `X-Discord-Timezone`, such as `Asia/Tokyo`. */
  timeZone: string
  /** `Cookie` for REST requests, as `fetchLoginPage` returns it; left out when undefined. */
  cookie: string | undefined
}

/**
 * Builds the headers that identify a user session as the Discord web client
 * in Chrome on Windows: a Chrome `User-Agent` with the client hints Chrome
 * sends beside it, the base64 JSON `X-Super-Properties`, `X-Discord-Locale`,
 * `X-Discord-Timezone` and the login page's cookies. `gatewayHeaders` are the
 * ones Chrome sends when the web client opens the Gateway socket. The super
 * properties carry the fields the web client sends when opened directly, which
 * is why the referrer fields are empty, in the web client's key order, which
 * the base64 JSON shows to Discord. They come back as an object too, because
 * the Gateway Identify sends them as its `properties`.
 *
 * @example
 * createUserClientHeaders({
 *   chromeMajorVersion: 159,
 *   clientBuildNumber: 684718,
 *   launchIds: { clientLaunchId: randomUUID(), launchSignature: launchSignatureFrom(randomUUID()), clientHeartbeatSessionId: randomUUID() },
 *   timeZone: 'Asia/Tokyo',
 *   cookie: '__dcfduid=...; __sdcfduid=...',
 * })
 * // => { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; ...) Chrome/159.0.0.0 ...', ... }, gatewayHeaders: { Origin: 'https://discord.com', ... }, superProperties: { os: 'Windows', ... } }
 */
export const createUserClientHeaders = ({
  chromeMajorVersion,
  clientBuildNumber,
  launchIds,
  timeZone,
  cookie,
}: UserClientHeadersOptions) => {
  const browserVersion = `${chromeMajorVersion}.0.0.0`
  // Chrome reports only the major version since its user agent reduction.
  const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browserVersion} Safari/537.36`
  const superProperties = {
    os: 'Windows',
    browser: 'Chrome',
    device: '',
    system_locale: 'en-US',
    browser_user_agent: userAgent,
    browser_version: browserVersion,
    os_version: '10',
    referrer: '',
    referring_domain: '',
    referrer_current: '',
    referring_domain_current: '',
    release_channel: 'stable',
    ...(clientBuildNumber === undefined ? {} : { client_build_number: clientBuildNumber }),
    client_event_source: null,
    has_client_mods: false,
    client_launch_id: launchIds.clientLaunchId,
    launch_signature: launchIds.launchSignature,
    client_heartbeat_session_id: launchIds.clientHeartbeatSessionId,
  }
  const clientHints = {
    'Sec-CH-UA': secChUa(chromeMajorVersion),
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"',
  }
  const headers = {
    'User-Agent': userAgent,
    ...clientHints,
    'X-Super-Properties': bytesToBase64(new TextEncoder().encode(JSON.stringify(superProperties))),
    'X-Discord-Locale': 'en-US',
    'X-Discord-Timezone': timeZone,
    ...(cookie === undefined ? {} : { Cookie: cookie }),
  }
  // The socket goes to gateway.discord.gg, so the discord.com cookies stay out of it.
  const gatewayHeaders = {
    'User-Agent': userAgent,
    ...clientHints,
    Origin: 'https://discord.com',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'websocket',
    'Sec-Fetch-Site': 'cross-site',
  }
  return { headers, gatewayHeaders, superProperties }
}
