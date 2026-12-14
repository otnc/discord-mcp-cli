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
}

/**
 * Builds the headers that identify a user session as the Discord web client
 * in Chrome on Windows: a Chrome `User-Agent`, the base64 JSON
 * `X-Super-Properties`, `X-Discord-Locale` and `X-Discord-Timezone`. The super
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
 * })
 * // => { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; ...) Chrome/159.0.0.0 ...', ... }, superProperties: { os: 'Windows', ... } }
 */
export const createUserClientHeaders = ({
  chromeMajorVersion,
  clientBuildNumber,
  launchIds,
  timeZone,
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
  const headers = {
    'User-Agent': userAgent,
    'X-Super-Properties': Buffer.from(JSON.stringify(superProperties)).toString('base64'),
    'X-Discord-Locale': 'en-US',
    'X-Discord-Timezone': timeZone,
  }
  return { headers, superProperties }
}
