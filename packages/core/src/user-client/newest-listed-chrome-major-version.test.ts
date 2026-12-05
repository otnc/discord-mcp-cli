import desktopUserAgents from 'top-user-agents/desktop'
import { describe, expect, it } from 'vitest'
import { newestListedChromeMajorVersion } from './newest-listed-chrome-major-version'

const chromeOn = (platform: string, major: number) =>
  `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`

describe('newestListedChromeMajorVersion', () => {
  it('returns the newest Windows Chrome major version', () => {
    const userAgents = [
      chromeOn('Windows NT 10.0; Win64; x64', 157),
      chromeOn('Windows NT 10.0; Win64; x64', 158),
      chromeOn('Macintosh; Intel Mac OS X 10_15_7', 160),
      `${chromeOn('Windows NT 10.0; Win64; x64', 161)} Edg/161.0.0.0`,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0',
    ]
    expect(newestListedChromeMajorVersion(userAgents)).toBe(158)
  })

  it('throws when no Windows Chrome entry is listed', () => {
    expect(() => newestListedChromeMajorVersion([chromeOn('X11; Linux x86_64', 158)])).toThrow(
      /no Windows Chrome entry/,
    )
  })

  it('finds a version in the installed top-user-agents list', () => {
    expect(newestListedChromeMajorVersion(desktopUserAgents)).toBeGreaterThan(140)
  })
})
