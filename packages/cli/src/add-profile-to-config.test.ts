import { parseConfig } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { addProfileToConfig } from './add-profile-to-config'

const botFromEnv = { type: 'bot', token: { env: 'DISCORD_BOT_TOKEN' } } as const

describe('addProfileToConfig', () => {
  it('starts a new config with the profile as the default', () => {
    const text = addProfileToConfig(undefined, {
      name: 'bot-main',
      profile: botFromEnv,
      makeDefault: true,
      acceptUserTokenRisk: false,
    })
    expect(JSON.parse(text)).toEqual({
      defaultProfile: 'bot-main',
      profiles: { 'bot-main': { type: 'bot', token: { env: 'DISCORD_BOT_TOKEN' } } },
    })
  })

  it('keeps the comments, other profiles and default of an existing config', () => {
    const existing = `{
  // the bot for the main server
  "defaultProfile": "bot-main",
  "profiles": {
    "bot-main": { "type": "bot", "token": { "env": "DISCORD_BOT_TOKEN" } },
  },
}
`
    const text = addProfileToConfig(existing, {
      name: 'alerts',
      profile: { type: 'webhook', url: { env: 'ALERTS_WEBHOOK_URL' } },
      makeDefault: false,
      acceptUserTokenRisk: false,
    })
    expect(text).toContain('// the bot for the main server')
    const config = parseConfig(text)
    expect(config.defaultProfile).toBe('bot-main')
    expect(Object.keys(config.profiles)).toEqual(['bot-main', 'alerts'])
    expect(config.profiles.alerts).toEqual({
      type: 'webhook',
      url: { from: 'env', name: 'ALERTS_WEBHOOK_URL' },
    })
  })

  it('replaces a profile with the same name and can move the default to it', () => {
    const existing = addProfileToConfig(undefined, {
      name: 'bot-main',
      profile: botFromEnv,
      makeDefault: true,
      acceptUserTokenRisk: false,
    })
    const withSecond = addProfileToConfig(existing, {
      name: 'bot-test',
      profile: { type: 'bot', token: { env: 'TEST_BOT_TOKEN' } },
      makeDefault: true,
      acceptUserTokenRisk: false,
    })
    const replaced = addProfileToConfig(withSecond, {
      name: 'bot-test',
      profile: { type: 'bot', token: 'inline-token' },
      makeDefault: false,
      acceptUserTokenRisk: false,
    })
    const config = parseConfig(replaced)
    expect(config.defaultProfile).toBe('bot-test')
    expect(config.profiles['bot-test']).toMatchObject({
      token: { from: 'inline', value: 'inline-token' },
    })
    expect(Object.keys(config.profiles)).toEqual(['bot-main', 'bot-test'])
  })

  it('records the acceptance of the user token risk only when asked to', () => {
    const user = { type: 'user', token: { env: 'DISCORD_USER_TOKEN' } } as const
    const accepted = addProfileToConfig(undefined, {
      name: 'me',
      profile: user,
      makeDefault: true,
      acceptUserTokenRisk: true,
    })
    const left = addProfileToConfig(undefined, {
      name: 'me',
      profile: user,
      makeDefault: true,
      acceptUserTokenRisk: false,
    })
    expect(parseConfig(accepted).acceptUserTokenRisk).toBe(true)
    expect(JSON.parse(left)).not.toHaveProperty('acceptUserTokenRisk')
  })

  it('refuses to turn a config into one that does not validate', () => {
    expect(() =>
      addProfileToConfig('{ "profiles": { "a": { "type": "bot" } } }', {
        name: 'b',
        profile: botFromEnv,
        makeDefault: false,
        acceptUserTokenRisk: false,
      }),
    ).toThrow(/Invalid config/)
  })
})
