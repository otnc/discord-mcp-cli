export type UserClientHeadersOptions = {
  chromeMajorVersion: number
  /** Omitted from `X-Super-Properties` when undefined. */
  clientBuildNumber: number | undefined
}

/**
 * Builds the headers that identify a user session as the Discord web client
 * in Chrome on Windows: a Chrome `User-Agent`, the base64 JSON
 * `X-Super-Properties`, and `X-Discord-Locale`. The super properties carry
 * the fields every official client sends.
 *
 * @example
 * createUserClientHeaders({ chromeMajorVersion: 159, clientBuildNumber: 684718 })
 * // => { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; ...) Chrome/159.0.0.0 ...', ... }
 */
export const createUserClientHeaders = ({
  chromeMajorVersion,
  clientBuildNumber,
}: UserClientHeadersOptions) => {
  const browserVersion = `${chromeMajorVersion}.0.0.0`
  // Chrome reports only the major version since its user agent reduction.
  const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browserVersion} Safari/537.36`
  const superProperties = {
    os: 'Windows',
    browser: 'Chrome',
    browser_user_agent: userAgent,
    browser_version: browserVersion,
    release_channel: 'stable',
    system_locale: 'en-US',
    ...(clientBuildNumber === undefined ? {} : { client_build_number: clientBuildNumber }),
  }
  return {
    'User-Agent': userAgent,
    'X-Super-Properties': Buffer.from(JSON.stringify(superProperties)).toString('base64'),
    'X-Discord-Locale': 'en-US',
  }
}
