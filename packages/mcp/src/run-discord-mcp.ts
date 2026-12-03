import { homedir } from 'node:os'
import {
  allTools,
  createAuditLog,
  createTargetGuard,
  defaultConfigPath,
  loadConfig,
  selectProfile,
} from '@djsk/discord-mcp-cli-core'
import { serve } from '@hono/node-server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import packageJson from '../package.json' with { type: 'json' }
import { createDiscordMcpServer } from './create-discord-mcp-server'
import { createHttpApp } from './create-http-app'
import { createProfileClients, describeProfileError } from './create-profile-clients'
import { parseLaunchOptions } from './parse-launch-options'
import { parseSettings } from './settings'
import { restTool } from './tools/rest-tool'
import { selectTools } from './tools/select-tools'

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
  const acceptUserTokenRisk = settings.DISCORD_MCP_ACCEPT_USER_TOKEN_RISK

  // Tools are chosen for the server profile's type. When no profile can be
  // selected yet, serve the bot tools so each call reports what is missing.
  const profileType = (() => {
    try {
      return selectProfile({
        profileName: settings.DISCORD_PROFILE,
        acceptUserTokenRisk,
        config,
        env,
      }).profile.type
    } catch (error) {
      log(`${describeProfileError(error)} Tool calls will fail until this is fixed.`)
      return 'bot'
    }
  })()

  const tools = selectTools(allTools, restTool, {
    toolsets: settings.DISCORD_TOOLSETS,
    readOnly: settings.DISCORD_MCP_READ_ONLY,
    enableRest: settings.DISCORD_MCP_ENABLE_REST,
    profileType,
  })
  const clients = createProfileClients({
    config,
    env,
    defaultProfileName: settings.DISCORD_PROFILE,
    acceptUserTokenRisk,
    clientVersion: packageJson.version,
  })
  const guard = createTargetGuard({
    guilds: settings.DISCORD_MCP_ALLOWED_GUILDS ?? config?.allowedGuilds,
    channels: settings.DISCORD_MCP_ALLOWED_CHANNELS ?? config?.allowedChannels,
  })
  const auditPath = settings.DISCORD_MCP_AUDIT_LOG
  const auditLog = auditPath === undefined ? undefined : createAuditLog(auditPath)
  // A failed audit write must not hide the result of a Discord call that already happened.
  const audit = auditLog && {
    record: (entry: Record<string, unknown>) =>
      auditLog
        .record(entry)
        .catch((error: Error) => log(`Could not write the audit log: ${error.message}`)),
  }
  const createServer = () =>
    createDiscordMcpServer({
      version: packageJson.version,
      tools,
      clients,
      guard,
      audit,
      auditReads: settings.DISCORD_MCP_AUDIT_READS,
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
    serveStdio(createServer)
  }
}
