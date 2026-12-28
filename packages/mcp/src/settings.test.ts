import { TOOLSETS } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { parseSettings, SettingsSchema } from './settings'

describe('SettingsSchema', () => {
  it('defaults to the default toolset with every switch off', () => {
    expect(SettingsSchema.parse({})).toEqual({
      DISCORD_TOOLSETS: ['default'],
      DISCORD_MCP_READ_ONLY: false,
      DISCORD_MCP_ENABLE_REST: false,
      DISCORD_MCP_CONFIRM_WRITES: false,
      DISCORD_MCP_AUDIT_READS: false,
      DISCORD_MCP_ACCEPT_USER_TOKEN_RISK: false,
    })
  })

  it('refuses a confirmation mode it does not know, rather than sending unconfirmed', () => {
    expect(() => parseSettings({ DISCORD_MCP_CONFIRM: 'ask' })).toThrow(/DISCORD_MCP_CONFIRM/)
  })

  it.each([
    ['1', true],
    ['true', true],
    ['0', false],
    ['false', false],
    ['', false],
  ])('reads the flag value %j as %s', (value, expected) => {
    expect(SettingsSchema.parse({ DISCORD_MCP_READ_ONLY: value }).DISCORD_MCP_READ_ONLY).toBe(
      expected,
    )
  })

  it('rejects a flag value it does not know, instead of guessing', () => {
    expect(() => SettingsSchema.parse({ DISCORD_MCP_ENABLE_REST: 'yes' })).toThrow()
  })

  it.each([
    [' default , ', ['default']],
    ['all', [...TOOLSETS]],
  ])('reads DISCORD_TOOLSETS=%j', (value, expected) => {
    expect(SettingsSchema.parse({ DISCORD_TOOLSETS: value }).DISCORD_TOOLSETS).toEqual(expected)
  })

  it('rejects an unknown toolset', () => {
    expect(() => SettingsSchema.parse({ DISCORD_TOOLSETS: 'default,moderaton' })).toThrow()
  })

  it('ignores unrelated environment variables', () => {
    expect(SettingsSchema.parse({ PATH: '/usr/bin', DISCORD_PROFILE: 'bot-main' })).toMatchObject({
      DISCORD_PROFILE: 'bot-main',
    })
  })

  it('names the variable and the allowed values when a setting is invalid', () => {
    expect(() => parseSettings({ DISCORD_MCP_READ_ONLY: 'yes' })).toThrow(
      /^Invalid settings:\n.*"0"\|"1".*\n {2}→ at DISCORD_MCP_READ_ONLY$/s,
    )
  })

  it('reads the allowlists as sets of IDs, and an empty value as no allowlist', () => {
    const settings = SettingsSchema.parse({
      DISCORD_MCP_ALLOWED_GUILDS: ' 100000000000000001 ,100000000000000002',
      DISCORD_MCP_ALLOWED_CHANNELS: '',
    })
    expect(settings.DISCORD_MCP_ALLOWED_GUILDS).toEqual(
      new Set(['100000000000000001', '100000000000000002']),
    )
    expect(settings.DISCORD_MCP_ALLOWED_CHANNELS).toBeUndefined()
  })

  it('reads the allowed profiles as a set of names, and an empty value as no list', () => {
    const settings = SettingsSchema.parse({
      DISCORD_MCP_ALLOWED_PROFILES: ' alerts , bot-main',
    })
    expect(settings.DISCORD_MCP_ALLOWED_PROFILES).toEqual(new Set(['alerts', 'bot-main']))
    expect(SettingsSchema.parse({}).DISCORD_MCP_ALLOWED_PROFILES).toBeUndefined()
  })

  it('reads the tool lists as sets of names, and an empty value as no list', () => {
    const settings = SettingsSchema.parse({
      DISCORD_MCP_TOOLS: ' discord_send_message , discord_rest',
      DISCORD_MCP_DISABLED_TOOLS: '',
    })
    expect(settings.DISCORD_MCP_TOOLS).toEqual(new Set(['discord_send_message', 'discord_rest']))
    expect(settings.DISCORD_MCP_DISABLED_TOOLS).toBeUndefined()
  })

  it.each(['DISCORD_MCP_TOOLS', 'DISCORD_MCP_DISABLED_TOOLS'])(
    'rejects a tool name in %s that no tool has, so a typo does not expose or hide the wrong tools',
    (variable) => {
      expect(() => parseSettings({ [variable]: 'discord_send_mesage' })).toThrow(
        new RegExp(`discord_send_mesage[^]*${variable}`),
      )
    },
  )

  it.each([
    ['', undefined],
    ['none', new Set()],
    [' users , roles ', new Set(['users', 'roles'])],
  ])('reads DISCORD_MCP_ALLOWED_MENTIONS=%j', (value, expected) => {
    expect(
      SettingsSchema.parse({ DISCORD_MCP_ALLOWED_MENTIONS: value }).DISCORD_MCP_ALLOWED_MENTIONS,
    ).toEqual(expected)
  })

  it.each(['here', 'none,users'])(
    'rejects DISCORD_MCP_ALLOWED_MENTIONS=%j rather than guessing what may ping',
    (value) => {
      expect(() => parseSettings({ DISCORD_MCP_ALLOWED_MENTIONS: value })).toThrow(
        /DISCORD_MCP_ALLOWED_MENTIONS/,
      )
    },
  )

  it('rejects an allowlist entry that is not an ID', () => {
    expect(() => parseSettings({ DISCORD_MCP_ALLOWED_CHANNELS: 'general' })).toThrow(
      /DISCORD_MCP_ALLOWED_CHANNELS/,
    )
  })

  it('reads fixed arguments as a JSON object', () => {
    expect(
      parseSettings({ DISCORD_MCP_FIXED_ARGUMENTS: '{"guild_id":"100000000000000001"}' })
        .DISCORD_MCP_FIXED_ARGUMENTS,
    ).toEqual({ guild_id: '100000000000000001' })
    expect(parseSettings({}).DISCORD_MCP_FIXED_ARGUMENTS).toBeUndefined()
  })

  it.each([
    ['not JSON', 'guild_id=1'],
    ['not an object', '["guild_id"]'],
  ])('refuses fixed arguments that are %s', (_, value) => {
    expect(() => parseSettings({ DISCORD_MCP_FIXED_ARGUMENTS: value })).toThrow(
      /DISCORD_MCP_FIXED_ARGUMENTS/,
    )
  })
})
