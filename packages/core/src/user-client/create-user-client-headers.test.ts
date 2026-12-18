import { describe, expect, it } from 'vitest'
import { createUserClientHeaders } from './create-user-client-headers'

const decodeSuperProperties = (headers: Record<string, string>) =>
  JSON.parse(Buffer.from(headers['X-Super-Properties'], 'base64').toString('utf8'))

const launchIds = {
  clientLaunchId: '9a65c85b-401d-4cf0-9c17-9676a68a482c',
  launchSignature: '477bea01-90cb-422d-9a38-aaa66ed3e25e',
  clientHeartbeatSessionId: '2fc3cabd-3ca0-4716-b399-496780c302d1',
}
const base = { chromeMajorVersion: 159, launchIds, timeZone: 'Asia/Tokyo', cookie: undefined }

describe('createUserClientHeaders', () => {
  it('describes a directly opened web client in Chrome on Windows', () => {
    const { headers, superProperties } = createUserClientHeaders({
      ...base,
      clientBuildNumber: 684718,
    })
    expect(headers['User-Agent']).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
    )
    expect(decodeSuperProperties(headers)).toEqual({
      os: 'Windows',
      browser: 'Chrome',
      device: '',
      system_locale: 'en-US',
      has_client_mods: false,
      browser_user_agent: headers['User-Agent'],
      browser_version: '159.0.0.0',
      os_version: '10',
      referrer: '',
      referring_domain: '',
      referrer_current: '',
      referring_domain_current: '',
      release_channel: 'stable',
      client_build_number: 684718,
      client_event_source: null,
      client_launch_id: launchIds.clientLaunchId,
      launch_signature: launchIds.launchSignature,
      client_heartbeat_session_id: launchIds.clientHeartbeatSessionId,
    })
    expect(superProperties).toEqual(decodeSuperProperties(headers))
    expect(headers['X-Discord-Locale']).toBe('en-US')
    expect(headers['X-Discord-Timezone']).toBe('Asia/Tokyo')
    expect(headers).toMatchObject({
      'Sec-CH-UA': '"Google Chrome";v="159", "Not/A)Brand";v="8", "Chromium";v="159"',
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
    })
    expect(headers).not.toHaveProperty('Cookie')
  })

  it('sends the login page cookies with REST requests', () => {
    const { headers } = createUserClientHeaders({
      ...base,
      clientBuildNumber: 1,
      cookie: 'a=1; b=2',
    })
    expect(headers.Cookie).toBe('a=1; b=2')
  })

  it('opens the Gateway socket with the same browser identity, as a cross-site request from discord.com without cookies', () => {
    const { headers, gatewayHeaders } = createUserClientHeaders({
      ...base,
      clientBuildNumber: 1,
      cookie: 'a=1',
    })
    expect(gatewayHeaders).toEqual({
      'User-Agent': headers['User-Agent'],
      'Sec-CH-UA': headers['Sec-CH-UA'],
      'Sec-CH-UA-Mobile': '?0',
      'Sec-CH-UA-Platform': '"Windows"',
      Origin: 'https://discord.com',
      'Accept-Language': 'en-US,en;q=0.9',
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'websocket',
      'Sec-Fetch-Site': 'cross-site',
    })
  })

  it('sends the keys in the order of the web client example on Userdoccers', () => {
    const { headers } = createUserClientHeaders({ ...base, clientBuildNumber: 684718 })
    expect(Object.keys(decodeSuperProperties(headers))).toEqual([
      'os',
      'browser',
      'device',
      'system_locale',
      'browser_user_agent',
      'browser_version',
      'os_version',
      'referrer',
      'referring_domain',
      'referrer_current',
      'referring_domain_current',
      'release_channel',
      'client_build_number',
      'client_event_source',
      'has_client_mods',
      'client_launch_id',
      'launch_signature',
      'client_heartbeat_session_id',
    ])
  })

  it('leaves the build number out when it is unknown', () => {
    const { headers } = createUserClientHeaders({ ...base, clientBuildNumber: undefined })
    expect(decodeSuperProperties(headers)).not.toHaveProperty('client_build_number')
  })
})
