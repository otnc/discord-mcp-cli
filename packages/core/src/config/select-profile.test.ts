import { describe, expect, it } from 'vitest'
import { parseConfig } from './parse-config'
import {
  NoProfileSelectedError,
  selectProfile,
  UserTokenRiskNotAcceptedError,
} from './select-profile'

const config = parseConfig(`{
  "defaultProfile": "default-bot",
  "profiles": {
    "default-bot": { "type": "bot", "token": { "env": "DEFAULT_TOKEN" } },
    "named-bot": { "type": "bot", "token": { "env": "NAMED_TOKEN" } },
    "me": { "type": "user", "token": { "env": "USER_TOKEN" } }
  }
}`)
const acceptingConfig = { ...config, acceptUserTokenRisk: true }
const botEnv = { DISCORD_BOT_TOKEN: 'from-env' }

describe('selectProfile', () => {
  it('prefers --token over every other source', () => {
    const selected = selectProfile({
      token: 'direct',
      tokenEnv: 'OTHER',
      profileName: 'named-bot',
      config,
      env: botEnv,
    })
    expect(selected).toMatchObject({
      name: '--token',
      profile: { type: 'bot', token: { from: 'inline', value: 'direct' }, apiVersion: 10 },
    })
  })

  it('prefers --token-env over a profile name', () => {
    const selected = selectProfile({
      tokenEnv: 'MY_TOKEN',
      profileName: 'named-bot',
      config,
      env: {},
    })
    expect(selected).toMatchObject({
      name: '--token-env MY_TOKEN',
      profile: { type: 'bot', token: { from: 'env', name: 'MY_TOKEN' } },
    })
  })

  it.each([
    ['--token', { token: 'https://discord.com/api/webhooks/1/t' }, { from: 'inline' }],
    ['--token-env', { tokenEnv: 'HOOK' }, { from: 'env', name: 'HOOK' }],
  ])('reads %s as a webhook URL when the token type is webhook', (_, source, url) => {
    const selected = selectProfile({ ...source, tokenType: 'webhook', config: undefined, env: {} })
    expect(selected.profile).toEqual({ type: 'webhook', url: expect.objectContaining(url) })
  })

  it('prefers a profile name over DISCORD_BOT_TOKEN', () => {
    expect(selectProfile({ profileName: 'named-bot', config, env: botEnv }).name).toBe('named-bot')
  })

  it('prefers DISCORD_BOT_TOKEN over the default profile', () => {
    expect(selectProfile({ config, env: botEnv })).toMatchObject({
      name: 'DISCORD_BOT_TOKEN',
      profile: { type: 'bot', token: { from: 'env', name: 'DISCORD_BOT_TOKEN' } },
    })
  })

  it('falls back to the default profile', () => {
    expect(selectProfile({ config, env: {} }).name).toBe('default-bot')
  })

  it('treats an empty DISCORD_BOT_TOKEN as unset', () => {
    expect(selectProfile({ config, env: { DISCORD_BOT_TOKEN: '' } }).name).toBe('default-bot')
  })

  it('fails when nothing selects a profile', () => {
    expect(() => selectProfile({ config: undefined, env: {} })).toThrow(NoProfileSelectedError)
  })

  it.each([
    ['in the config', config],
    ['without a config', undefined],
  ])('fails for a profile name that is not %s', (_, maybeConfig) => {
    expect(() => selectProfile({ profileName: 'nope', config: maybeConfig, env: {} })).toThrow(
      'Profile nope is not in the config',
    )
  })

  describe('user tokens', () => {
    it('refuses a user profile until the risk is accepted', () => {
      expect(() => selectProfile({ profileName: 'me', config, env: {} })).toThrow(
        /Profile me uses a user token\. .*Terms of Service/,
      )
      expect(() =>
        selectProfile({ token: 't', tokenType: 'user', config: undefined, env: {} }),
      ).toThrow(UserTokenRiskNotAcceptedError)
    })

    it.each([
      ['the config', { profileName: 'me', config: acceptingConfig, env: {} }],
      ['the flag', { profileName: 'me', config, env: {}, acceptUserTokenRisk: true }],
    ])('accepts the risk through %s', (_, selection) => {
      expect(selectProfile(selection).profile).toMatchObject({ type: 'user', apiVersion: 9 })
    })

    it('reads a direct user token as a user profile once accepted', () => {
      const selected = selectProfile({
        token: 't',
        tokenType: 'user',
        acceptUserTokenRisk: true,
        config: undefined,
        env: {},
      })
      expect(selected.profile).toMatchObject({ type: 'user', apiVersion: 9 })
    })
  })
})
