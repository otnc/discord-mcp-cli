import { describe, expect, it } from 'vitest'
import { renderMcpClientConfig } from './render-mcp-client-config'

const linux = { platform: 'linux' } as const
const env = { DISCORD_PROFILE: 'bot-main', DISCORD_TOOLSETS: 'default,moderation' }

describe('renderMcpClientConfig', () => {
  it('gives Claude Code a claude mcp add command', () => {
    expect(renderMcpClientConfig('claude-code', env, linux)).toBe(
      'claude mcp add discord --env DISCORD_PROFILE=bot-main --env DISCORD_TOOLSETS=default,moderation -- npx -y @djsk/discord-mcp\n',
    )
  })

  it('wraps npx in cmd /c on native Windows', () => {
    expect(renderMcpClientConfig('claude-code', {}, { platform: 'win32' })).toBe(
      'claude mcp add discord -- cmd /c npx -y @djsk/discord-mcp\n',
    )
  })

  it('quotes a value the shell would split', () => {
    expect(
      renderMcpClientConfig(
        'claude-code',
        {
          DISCORD_MCP_CLI_CONFIG: "/home/me/my config's.jsonc",
        },
        linux,
      ),
    ).toBe(
      String.raw`claude mcp add discord --env 'DISCORD_MCP_CLI_CONFIG=/home/me/my config'\''s.jsonc' -- npx -y @djsk/discord-mcp` +
        '\n',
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
