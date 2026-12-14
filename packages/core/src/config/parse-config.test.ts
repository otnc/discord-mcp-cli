import { describe, expect, it } from 'vitest'
import { parseConfig } from './parse-config'

describe('parseConfig', () => {
  it('defaults bot profiles to v10 and user profiles to v9 for REST and gateway', () => {
    const config = parseConfig(`{
      "profiles": {
        "bot-main": { "type": "bot", "token": { "env": "DISCORD_BOT_TOKEN" } },
        "user-main": { "type": "user", "token": { "env": "DISCORD_USER_TOKEN" } }
      }
    }`)
    expect(config.profiles['bot-main']).toMatchObject({ apiVersion: 10, gatewayVersion: 10 })
    expect(config.profiles['user-main']).toMatchObject({ apiVersion: 9, gatewayVersion: 9 })
  })

  it('defaults OAuth2 profiles to API v10', () => {
    const config = parseConfig(`{
      "profiles": { "oauth-main": { "type": "oauth", "token": { "env": "DISCORD_OAUTH_TOKEN" } } }
    }`)
    expect(config.profiles['oauth-main']).toEqual({
      type: 'oauth',
      token: { from: 'env', name: 'DISCORD_OAUTH_TOKEN' },
      apiVersion: 10,
    })
  })

  it('reads the allowlists into sets, and leaves them unset when absent', () => {
    const config = parseConfig(`{
      "allowedGuilds": ["100000000000000001", "100000000000000001"],
      "allowedChannels": ["200000000000000001"]
    }`)
    expect(config.allowedGuilds).toEqual(new Set(['100000000000000001']))
    expect(config.allowedChannels).toEqual(new Set(['200000000000000001']))
    expect(parseConfig('{}').allowedGuilds).toBeUndefined()
  })

  it.each([
    ['an empty list', '[]'],
    ['a name instead of an ID', '["general"]'],
  ])('refuses an allowlist with %s', (_, list) => {
    expect(() => parseConfig(`{ "allowedChannels": ${list} }`)).toThrow(/allowedChannels/)
  })

  it('reads allowedMentions into a set, where an empty list allows no pings', () => {
    expect(parseConfig('{ "allowedMentions": ["users", "roles"] }').allowedMentions).toEqual(
      new Set(['users', 'roles']),
    )
    expect(parseConfig('{ "allowedMentions": [] }').allowedMentions).toEqual(new Set())
    expect(parseConfig('{}').allowedMentions).toBeUndefined()
  })

  it('refuses a mention type Discord does not have', () => {
    expect(() => parseConfig('{ "allowedMentions": ["here"] }')).toThrow(/allowedMentions/)
  })

  it('lets a profile set the REST and gateway versions separately', () => {
    const config = parseConfig(`{
      "profiles": {
        "user-v10": { "type": "user", "token": "t", "apiVersion": 10, "gatewayVersion": 9 }
      }
    }`)
    expect(config.profiles['user-v10']).toMatchObject({ apiVersion: 10, gatewayVersion: 9 })
  })

  it('reads inline and environment credentials into one shape', () => {
    const config = parseConfig(`{
      "profiles": {
        "inline": { "type": "bot", "token": "abc" },
        "from-env": { "type": "webhook", "url": { "env": "DISCORD_WEBHOOK_URL" } }
      }
    }`)
    expect(config.profiles.inline).toMatchObject({ token: { from: 'inline', value: 'abc' } })
    expect(config.profiles['from-env']).toMatchObject({
      url: { from: 'env', name: 'DISCORD_WEBHOOK_URL' },
    })
  })

  it('accepts comments and trailing commas', () => {
    const config = parseConfig(`{
      // the bot used in CI
      "profiles": { "ci": { "type": "bot", "token": "t", }, },
    }`)
    expect(Object.keys(config.profiles)).toEqual(['ci'])
  })

  it('treats a missing profiles object as no profiles', () => {
    expect(parseConfig('{}').profiles).toEqual({})
  })

  it('leaves the user token risk unaccepted unless the config accepts it', () => {
    expect(parseConfig('{}').acceptUserTokenRisk).toBe(false)
    expect(parseConfig('{ "acceptUserTokenRisk": true }').acceptUserTokenRisk).toBe(true)
  })

  it.each([
    ['an unknown top-level key', '{ "profile": {} }'],
    ['an unknown profile key', '{ "profiles": { "b": { "type": "bot", "tokenEnv": "X" } } }'],
    [
      'an unknown key next to env',
      '{ "profiles": { "b": { "type": "bot", "token": { "env": "X", "x": 1 } } } }',
    ],
    ['an unknown profile type', '{ "profiles": { "b": { "type": "client", "token": "t" } } }'],
    [
      'a webhook profile with a token',
      '{ "profiles": { "w": { "type": "webhook", "token": "t" } } }',
    ],
    ['an empty token', '{ "profiles": { "b": { "type": "bot", "token": "" } } }'],
    [
      'a fractional API version',
      '{ "profiles": { "b": { "type": "bot", "token": "t", "apiVersion": 9.5 } } }',
    ],
    ['a defaultProfile that names no profile', '{ "defaultProfile": "missing", "profiles": {} }'],
  ])('rejects %s', (_, text) => {
    expect(() => parseConfig(text)).toThrow(/^Invalid config:/)
  })

  it('reports where the JSONC syntax breaks', () => {
    expect(() => parseConfig('{\n  "profiles": {\n    "b": }\n}')).toThrow(
      /^Config is not valid JSONC: ValueExpected at 3:10/,
    )
  })

  it('does not echo an inline token in a validation error', () => {
    const text =
      '{ "profiles": { "b": { "type": "bot", "token": "sup3r-secret", "apiVersion": 0 } } }'
    expect(() => parseConfig(text)).toThrow(/apiVersion/)
    expect(() => parseConfig(text)).not.toThrow(/sup3r-secret/)
  })
})
