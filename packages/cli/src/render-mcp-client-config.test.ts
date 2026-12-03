import { describe, expect, it } from 'vitest'
import { defaultShell, renderMcpClientConfig } from './render-mcp-client-config'

const linux = { platform: 'linux', shell: 'posix' } as const
const windows = { platform: 'win32', shell: 'powershell' } as const
const env = { DISCORD_PROFILE: 'bot-main', DISCORD_TOOLSETS: 'default,moderation' }
const windowsLaunch = { command: 'cmd', args: ['/c', 'npx', '-y', '@djsk/discord-mcp'] }

describe('defaultShell', () => {
  it.each([
    ['win32', {}, 'powershell'],
    ['win32', { SHELL: '/usr/bin/bash' }, 'posix'],
    ['linux', {}, 'posix'],
    ['darwin', { SHELL: '/bin/zsh' }, 'posix'],
  ] as const)('picks for %s with %j: %s', (platform, env, shell) => {
    expect(defaultShell(platform, env)).toBe(shell)
  })
})

describe('renderMcpClientConfig', () => {
  it('gives Claude Code a claude mcp add command', () => {
    expect(renderMcpClientConfig('claude-code', env, linux)).toBe(
      'claude mcp add discord --env DISCORD_PROFILE=bot-main --env DISCORD_TOOLSETS=default,moderation -- npx -y @djsk/discord-mcp\n',
    )
  })

  it('quotes a value a POSIX shell would split', () => {
    expect(
      renderMcpClientConfig(
        'claude-code',
        { DISCORD_MCP_CLI_CONFIG: "/home/me/my config's.jsonc" },
        linux,
      ),
    ).toBe(
      String.raw`claude mcp add discord --env 'DISCORD_MCP_CLI_CONFIG=/home/me/my config'\''s.jsonc' -- npx -y @djsk/discord-mcp` +
        '\n',
    )
  })

  it('quotes for PowerShell what it would expand or splat', () => {
    expect(renderMcpClientConfig('claude-code', env, windows)).toBe(
      "claude mcp add discord --env DISCORD_PROFILE=bot-main --env DISCORD_TOOLSETS=default,moderation -- cmd /c npx -y '@djsk/discord-mcp'\n",
    )
  })

  it('doubles quotes, typographic ones included, inside a PowerShell string', () => {
    const output = renderMcpClientConfig(
      'claude-code',
      { DISCORD_MCP_CLI_CONFIG: String.raw`C:\Users\me\it's ‘x’ $HOME.jsonc` },
      windows,
    )
    expect(output).toContain(
      String.raw`--env 'DISCORD_MCP_CLI_CONFIG=C:\Users\me\it''s ‘‘x’’ $HOME.jsonc'`,
    )
  })

  it('starts npx through cmd /c on Windows, whatever the shell', () => {
    expect(renderMcpClientConfig('claude-code', {}, { platform: 'win32', shell: 'posix' })).toBe(
      'claude mcp add discord -- cmd /c npx -y @djsk/discord-mcp\n',
    )
  })

  it.each(['claude-desktop', 'cursor'] as const)('gives %s an mcpServers entry', (client) => {
    expect(JSON.parse(renderMcpClientConfig(client, env, linux))).toEqual({
      mcpServers: { discord: { command: 'npx', args: ['-y', '@djsk/discord-mcp'], env } },
    })
  })

  it('gives VS Code a typed stdio server', () => {
    expect(JSON.parse(renderMcpClientConfig('vscode', env, linux))).toEqual({
      servers: {
        discord: { type: 'stdio', command: 'npx', args: ['-y', '@djsk/discord-mcp'], env },
      },
    })
  })

  it.each([
    ['claude-desktop', 'mcpServers'],
    ['cursor', 'mcpServers'],
    ['vscode', 'servers'],
  ] as const)('starts npx through cmd /c for %s on Windows', (client, serversKey) => {
    const config = JSON.parse(renderMcpClientConfig(client, {}, windows))
    expect(config[serversKey].discord).toMatchObject(windowsLaunch)
  })

  it('gives Codex a TOML table', () => {
    expect(renderMcpClientConfig('codex', env, linux)).toBe(
      [
        '[mcp_servers.discord]',
        'command = "npx"',
        'args = ["-y", "@djsk/discord-mcp"]',
        '',
        '[mcp_servers.discord.env]',
        'DISCORD_PROFILE = "bot-main"',
        'DISCORD_TOOLSETS = "default,moderation"',
        '',
      ].join('\n'),
    )
  })

  it('starts npx through cmd /c for Codex on Windows', () => {
    expect(renderMcpClientConfig('codex', {}, windows)).toBe(
      '[mcp_servers.discord]\ncommand = "cmd"\nargs = ["/c", "npx", "-y", "@djsk/discord-mcp"]\n',
    )
  })

  it('escapes Windows paths in TOML strings', () => {
    expect(
      renderMcpClientConfig(
        'codex',
        { DISCORD_MCP_CLI_CONFIG: String.raw`C:\Users\me "x".jsonc` },
        linux,
      ),
    ).toContain(String.raw`DISCORD_MCP_CLI_CONFIG = "C:\\Users\\me \"x\".jsonc"`)
  })

  it('leaves the env out when there is nothing to set', () => {
    expect(renderMcpClientConfig('codex', {}, linux)).toBe(
      '[mcp_servers.discord]\ncommand = "npx"\nargs = ["-y", "@djsk/discord-mcp"]\n',
    )
    expect(
      JSON.parse(renderMcpClientConfig('cursor', {}, linux)).mcpServers.discord,
    ).not.toHaveProperty('env')
  })
})
