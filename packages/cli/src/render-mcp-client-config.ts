export const MCP_CLIENTS = ['claude-code', 'claude-desktop', 'cursor', 'vscode', 'codex'] as const
export type McpClient = (typeof MCP_CLIENTS)[number]

export const SHELLS = ['posix', 'powershell'] as const
export type Shell = (typeof SHELLS)[number]

/**
 * The shell print-config most likely runs in: PowerShell on Windows, unless
 * `SHELL` is set, as Git Bash, MSYS2 and Cygwin do; otherwise a POSIX shell.
 *
 * @example
 * defaultShell(process.platform, process.env) // => 'powershell' in Windows Terminal
 */
export const defaultShell = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv): Shell =>
  platform === 'win32' && env.SHELL === undefined ? 'powershell' : 'posix'

const SERVER_NAME = 'discord'
const NPX_ARGS = ['-y', '@djsk/discord-mcp']

// PowerShell expands `$x`, splats a bare `@x` and ends a single-quoted string
// at typographic quotes too, so anything beyond plain characters goes in quotes.
const quoters: Record<Shell, (value: string) => string> = {
  posix: (value) =>
    /^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replaceAll("'", String.raw`'\''`)}'`,
  powershell: (value) =>
    /^[\w=:,./-]+$/.test(value) ? value : `'${value.replace(/['‘’‚‛]/g, '$&$&')}'`,
}

// JSON string escaping is valid for TOML basic strings, which share its escapes.
const tomlString = (value: string) => JSON.stringify(value)

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

export type RenderOptions = {
  /** Where the client runs; on Windows, `npx` is started through `cmd /c`, as clients cannot spawn `npx.cmd` directly. */
  platform: NodeJS.Platform
  /** Shell the `claude mcp add` command is quoted for. */
  shell: Shell
}

const launchCommand = (platform: NodeJS.Platform) =>
  platform === 'win32'
    ? { command: 'cmd', args: ['/c', 'npx', ...NPX_ARGS] }
    : { command: 'npx', args: NPX_ARGS }

const stdioServer = (env: Record<string, string>, platform: NodeJS.Platform) => ({
  ...launchCommand(platform),
  ...(Object.keys(env).length > 0 ? { env } : {}),
})

const renderers: Record<
  McpClient,
  (env: Record<string, string>, options: RenderOptions) => string
> = {
  'claude-code': (env, { platform, shell }) => {
    const { command, args } = launchCommand(platform)
    const quote = quoters[shell]
    const words = [
      ...Object.entries(env).flatMap(([name, value]) => ['--env', quote(`${name}=${value}`)]),
      quote('--'),
      ...[command, ...args].map(quote),
    ]
    return `claude mcp add ${SERVER_NAME} ${words.join(' ')}\n`
  },
  'claude-desktop': (env, { platform }) =>
    json({ mcpServers: { [SERVER_NAME]: stdioServer(env, platform) } }),
  cursor: (env, { platform }) =>
    json({ mcpServers: { [SERVER_NAME]: stdioServer(env, platform) } }),
  vscode: (env, { platform }) =>
    json({ servers: { [SERVER_NAME]: { type: 'stdio', ...stdioServer(env, platform) } } }),
  codex: (env, { platform }) => {
    const { command, args } = launchCommand(platform)
    const lines = [
      `[mcp_servers.${SERVER_NAME}]`,
      `command = ${tomlString(command)}`,
      `args = [${args.map(tomlString).join(', ')}]`,
    ]
    const entries = Object.entries(env)
    if (entries.length > 0) {
      lines.push('', `[mcp_servers.${SERVER_NAME}.env]`)
      for (const [name, value] of entries) lines.push(`${name} = ${tomlString(value)}`)
    }
    return `${lines.join('\n')}\n`
  },
}

/**
 * Renders what a client needs to start the MCP server through `npx`, with the
 * given environment: a `claude mcp add` command quoted for `shell` for Claude
 * Code, JSON for Claude Desktop, Cursor and VS Code, and TOML for Codex. On
 * Windows every client starts `npx` through `cmd /c`.
 *
 * @example
 * const env = { DISCORD_PROFILE: 'bot-main' }
 * process.stdout.write(renderMcpClientConfig('vscode', env, { platform: 'linux', shell: 'posix' }))
 */
export const renderMcpClientConfig = (
  client: McpClient,
  env: Record<string, string>,
  options: RenderOptions,
) => renderers[client](env, options)
