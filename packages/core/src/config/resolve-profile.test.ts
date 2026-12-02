import { describe, expect, it } from 'vitest'
import { ProfileSchema } from './config-schema'
import { resolveProfile } from './resolve-profile'

const profile = (input: unknown) => ProfileSchema.parse(input)

describe('resolveProfile', () => {
  it('resolves an inline bot token with its versions', () => {
    const resolved = resolveProfile(profile({ type: 'bot', token: 'abc' }), {})
    expect(resolved).toMatchObject({ type: 'bot', apiVersion: 10, gatewayVersion: 10 })
    expect(resolved.type === 'bot' && resolved.token.reveal()).toBe('abc')
  })

  it('reads a user token from the named environment variable', () => {
    const resolved = resolveProfile(profile({ type: 'user', token: { env: 'MY_TOKEN' } }), {
      MY_TOKEN: 'from-env',
    })
    expect(resolved).toMatchObject({ type: 'user', apiVersion: 9, gatewayVersion: 9 })
    expect(resolved.type === 'user' && resolved.token.reveal()).toBe('from-env')
  })

  it.each([
    ['unset', {}],
    ['empty', { MY_TOKEN: '' }],
  ])('names the environment variable when it is %s', (_, env) => {
    expect(() => resolveProfile(profile({ type: 'bot', token: { env: 'MY_TOKEN' } }), env)).toThrow(
      'Environment variable MY_TOKEN is not set',
    )
  })

  it('splits a webhook URL from the environment into ID and token', () => {
    const resolved = resolveProfile(profile({ type: 'webhook', url: { env: 'HOOK' } }), {
      HOOK: 'https://discord.com/api/webhooks/42/hook-token',
    })
    expect(resolved).toMatchObject({ type: 'webhook', id: '42' })
    expect(resolved.type === 'webhook' && resolved.token.reveal()).toBe('hook-token')
  })

  it('keeps the token out of logs and JSON', () => {
    const resolved = resolveProfile(profile({ type: 'bot', token: 'sup3r-secret' }), {})
    expect(JSON.stringify(resolved)).not.toContain('sup3r-secret')
  })
})
