export const MCP_CLIENTS = ['claude-code', 'claude-desktop', 'cursor', 'vscode', 'codex'] as const
export type McpClient = (typeof MCP_CLIENTS)[number]

const SERVER_NAME = 'discord'
const COMMAND = 'npx'
const ARGS = ['-y', '@djsk/discord-mcp']

const shellQuote = (value: string) =>
  /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`

// JSON string escaping is valid for TOML basic strings, which share its escapes.
const tomlString = (value: string) => JSON.stringify(value)

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

export type RenderOptions = {
  /** Where the client runs; native Windows needs `cmd /c` to start `npx` for Claude Code. */
  platform: NodeJS.Platform
}

const renderers: Record<
  McpClient,
  (env: Record<string, string>, options: RenderOptions) => string
> = {
  'claude-code': (env, { platform }) =>
    `${[
      'claude mcp add',
      SERVER_NAME,
      ...Object.entries(env).map(([name, value]) => `--env ${shellQuote(`${name}=${value}`)}`),
      '--',
      ...(platform === 'win32' ? ['cmd', '/c'] : []),
      COMMAND,
      ...ARGS,
    ].join(' ')}\n`,
  'claude-desktop': (env) => json({ mcpServers: { [SERVER_NAME]: stdioServer(env) } }),
  cursor: (env) => json({ mcpServers: { [SERVER_NAME]: stdioServer(env) } }),
  vscode: (env) => json({ servers: { [SERVER_NAME]: { type: 'stdio', ...stdioServer(env) } } }),
  codex: (env) => {
    const lines = [
      `[mcp_servers.${SERVER_NAME}]`,
      `command = ${tomlString(COMMAND)}`,
      `args = [${ARGS.map(tomlString).join(', ')}]`,
    ]
    const entries = Object.entries(env)
    if (entries.length > 0) {
      lines.push('', `[mcp_servers.${SERVER_NAME}.env]`)
      for (const [name, value] of entries) lines.push(`${name} = ${tomlString(value)}`)
    }
    return `${lines.join('\n')}\n`
  },
}

const stdioServer = (env: Record<string, string>) => ({
  command: COMMAND,
  args: ARGS,
  ...(Object.keys(env).length > 0 ? { env } : {}),
})

/**
 * Renders what a client needs to start the MCP server through `npx`, with the
 * given environment: a `claude mcp add` command for Claude Code, JSON for
 * Claude Desktop, Cursor and VS Code, and TOML for Codex.
 *
 * @example
 * const env = { DISCORD_PROFILE: 'bot-main' }
 * process.stdout.write(renderMcpClientConfig('vscode', env, { platform: process.platform }))
 */
export const renderMcpClientConfig = (
  client: McpClient,
  env: Record<string, string>,
  options: RenderOptions,
) => renderers[client](env, options)
