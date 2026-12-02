import { describe, expect, it } from 'vitest'
import { defaultConfigPath } from './default-config-path'

describe('defaultConfigPath', () => {
  it('prefers DISCORD_MCP_CLI_CONFIG on every platform', () => {
    const env = { DISCORD_MCP_CLI_CONFIG: '/etc/discord.jsonc', XDG_CONFIG_HOME: '/xdg' }
    expect(defaultConfigPath({ env, platform: 'linux', homeDir: '/home/me' })).toBe(
      '/etc/discord.jsonc',
    )
    expect(defaultConfigPath({ env, platform: 'win32', homeDir: 'C:\\Users\\me' })).toBe(
      '/etc/discord.jsonc',
    )
  })

  it.each([
    ['XDG_CONFIG_HOME when set', { XDG_CONFIG_HOME: '/xdg' }, '/xdg/discord-mcp-cli/config.jsonc'],
    ['~/.config without XDG_CONFIG_HOME', {}, '/home/me/.config/discord-mcp-cli/config.jsonc'],
    [
      '~/.config when XDG_CONFIG_HOME is empty',
      { XDG_CONFIG_HOME: '' },
      '/home/me/.config/discord-mcp-cli/config.jsonc',
    ],
  ])('uses %s outside Windows', (_, env, expected) => {
    expect(defaultConfigPath({ env, platform: 'linux', homeDir: '/home/me' })).toBe(expected)
  })

  it.each([
    ['APPDATA when set', { APPDATA: 'D:\\Roaming' }, 'D:\\Roaming\\discord-mcp-cli\\config.jsonc'],
    [
      'AppData\\Roaming without APPDATA',
      {},
      'C:\\Users\\me\\AppData\\Roaming\\discord-mcp-cli\\config.jsonc',
    ],
  ])('uses %s on Windows', (_, env, expected) => {
    expect(defaultConfigPath({ env, platform: 'win32', homeDir: 'C:\\Users\\me' })).toBe(expected)
  })

  it('ignores XDG_CONFIG_HOME on Windows', () => {
    const env = { APPDATA: 'D:\\Roaming', XDG_CONFIG_HOME: '/xdg' }
    expect(defaultConfigPath({ env, platform: 'win32', homeDir: 'C:\\Users\\me' })).toBe(
      'D:\\Roaming\\discord-mcp-cli\\config.jsonc',
    )
  })
})
