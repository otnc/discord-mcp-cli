import { homedir } from 'node:os'
import {
  createAuditLog,
  defaultConfigPath,
  defaultGatewayStorePath,
  gatewayStoreContext,
  loadConfig,
} from '@djsk/discord-mcp-cli-core'
import { serve } from '@hono/node-server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { createHttpApp } from './create-http-app'
import { createServerFactory } from './create-server-factory'
import { parseLaunchOptions } from './parse-launch-options'
import { parseSettings } from './settings'

// stdout carries the MCP protocol over stdio, so everything for people goes to stderr.
const log = (message: string) => {
  process.stderr.write(`discord-mcp: ${message}\n`)
}

export type RunDiscordMcpOptions = {
  /** The command line after the executable, such as `['--http', '--port', '8080']`. */
  args: readonly string[]
  /** Settings, the config location and token variables, as in `process.env`. */
  env: NodeJS.ProcessEnv
}

/**
 * Starts the discord-mcp server: over stdio, or Streamable HTTP with `--http`.
 * It resolves once the server is started, and the server then keeps the
 * process alive. Invalid options, settings or config reject before anything
 * is served. Warnings go to stderr, because stdout carries the protocol.
 *
 * @example
 * await runDiscordMcp({ args: process.argv.slice(2), env: process.env })
 */
export const runDiscordMcp = async ({ args, env }: RunDiscordMcpOptions) => {
  const launch = parseLaunchOptions(args)
  const settings = parseSettings(env)
  const bearerToken = settings.DISCORD_MCP_HTTP_TOKEN
  if (launch.http && bearerToken === undefined) {
    throw new Error(
      'Set DISCORD_MCP_HTTP_TOKEN to a random token of at least 32 characters to serve HTTP.',
    )
  }
  const config = await loadConfig(
    defaultConfigPath({ env, platform: process.platform, homeDir: homedir() }),
  )
  const auditPath = settings.DISCORD_MCP_AUDIT_LOG
  const auditLog = auditPath === undefined ? undefined : createAuditLog(auditPath)
  // A failed audit write must not hide the result of a Discord call that already happened.
  const audit = auditLog && {
    record: (entry: Record<string, unknown>) =>
      auditLog
        .record(entry)
        .catch((error: Error) => log(`Could not write the audit log: ${error.message}`)),
  }
  const createServer = createServerFactory({
    settings,
    config,
    env,
    audit,
    warn: log,
    transport: launch.http ? 'http' : 'stdio',
    toolContext: gatewayStoreContext((profileName) =>
      defaultGatewayStorePath({ env, platform: process.platform, homeDir: homedir(), profileName }),
    ),
  })

  if (launch.http && bearerToken !== undefined) {
    const allowedHosts = launch.allowedHosts ?? settings.DISCORD_MCP_ALLOWED_HOSTS
    if (!launch.loopback) {
      log(`Serving on ${launch.host}, which other machines can reach. Put TLS in front of it.`)
      if (allowedHosts === undefined) {
        log(
          'Any Host header is accepted. Set --allowed-hosts or DISCORD_MCP_ALLOWED_HOSTS to the names clients use.',
        )
      }
    }
    const app = createHttpApp({ createServer, bearerToken, host: launch.host, allowedHosts })
    serve({ fetch: app.fetch, hostname: launch.host, port: launch.port }, ({ port }) =>
      log(
        `Serving MCP at http://${launch.host.includes(':') ? `[${launch.host}]` : launch.host}:${port}/mcp`,
      ),
    )
  } else {
    serveStdio(() => createServer())
  }
}
