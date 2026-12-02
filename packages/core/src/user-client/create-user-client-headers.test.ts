import { describe, expect, it } from 'vitest'
import { createUserClientHeaders } from './create-user-client-headers'

const decodeSuperProperties = (headers: Record<string, string>) =>
  JSON.parse(Buffer.from(headers['X-Super-Properties'], 'base64').toString('utf8'))

describe('createUserClientHeaders', () => {
  it('describes Chrome on Windows in the user agent and super properties alike', () => {
    const headers = createUserClientHeaders({ chromeMajorVersion: 159, clientBuildNumber: 684718 })
    expect(headers['User-Agent']).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
    )
    expect(decodeSuperProperties(headers)).toEqual({
      os: 'Windows',
      browser: 'Chrome',
      browser_user_agent: headers['User-Agent'],
      browser_version: '159.0.0.0',
      release_channel: 'stable',
      system_locale: 'en-US',
      client_build_number: 684718,
    })
    expect(headers['X-Discord-Locale']).toBe('en-US')
  })

  it('leaves the build number out when it is unknown', () => {
    const headers = createUserClientHeaders({
      chromeMajorVersion: 159,
      clientBuildNumber: undefined,
    })
    expect(decodeSuperProperties(headers)).not.toHaveProperty('client_build_number')
  })
})
