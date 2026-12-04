import { parseConfig, withoutGatewayStore } from '@djsk/discord-mcp-cli-core'
import { createHttpApp } from './create-http-app'
import { createServerFactory } from './create-server-factory'
import { parseSettings } from './settings'

// createMcpHonoApp checks Host against localhost for loopback names and warns
// for 0.0.0.0 and ::. A serverless host has no bind address, so any other name
// turns both off and leaves only allowedHosts, which is what applies there.
const SERVERLESS_HOST = 'serverless'
const GATEWAY_TOOLSETS = new Set(['inbox', 'interactions'])

export type DiscordMcpAppOptions = {
  /**
   * The server settings and the variables profiles read their credentials
   * from, such as `process.env` or a Worker's `env`. Values that are not
   * strings, such as Worker bindings, are ignored.
   */
  // object, not Record<string, unknown>: a Worker's generated Env is an interface,
  // which has no index signature and so is not assignable to a Record.
  env: object
  /**
   * The text of a config file (JSONC), for profiles other than
   * `DISCORD_BOT_TOKEN`. Point its credentials at variables in `env` with
   * `{ "env": "NAME" }` rather than writing them inline.
   */
  config?: string
}

/**
 * Builds the discord-mcp Streamable HTTP server as a Hono app, for hosts that
 * call `fetch`, such as Cloudflare Workers and Vercel. It serves `/mcp` behind
 * the bearer token in `DISCORD_MCP_HTTP_TOKEN`, statelessly, and `/health`.
 * Everything comes from `env` and `config`; nothing is read from files, and
 * nothing needs Node APIs.
 *
 * Throws when a setting or the config is invalid, when
 * `DISCORD_MCP_HTTP_TOKEN` is missing, or when `DISCORD_MCP_AUDIT_LOG` is
 * set, since the audit log is a local file. A profile that cannot be selected
 * only warns through `console.warn`; tool calls then report what is missing.
 * The `inbox` and `interactions` toolsets read the Gateway daemon's local
 * store, so they are left out with a warning.
 *
 * @example
 * // Cloudflare Workers
 * import { env } from 'cloudflare:workers'
 * import { createDiscordMcpApp } from '@djsk/discord-mcp'
 * export default createDiscordMcpApp({ env })
 */
export const createDiscordMcpApp = ({ env, config }: DiscordMcpAppOptions) => {
  const stringEnv = Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
  const settings = parseSettings(stringEnv)
  const bearerToken = settings.DISCORD_MCP_HTTP_TOKEN
  if (bearerToken === undefined) {
    throw new Error('Set DISCORD_MCP_HTTP_TOKEN to a random token of at least 32 characters.')
  }
  if (settings.DISCORD_MCP_AUDIT_LOG !== undefined) {
    throw new Error(
      'DISCORD_MCP_AUDIT_LOG names a local file, which createDiscordMcpApp does not write. Unset it.',
    )
  }
  const warn = (message: string) => console.warn(`discord-mcp: ${message}`)
  if (settings.DISCORD_TOOLSETS.some((toolset) => GATEWAY_TOOLSETS.has(toolset))) {
    warn(
      'Leaving out the inbox and interactions toolsets: they read the store of discord-cli gateway, which a serverless host does not have.',
    )
  }
  const createServer = createServerFactory({
    settings: {
      ...settings,
      DISCORD_TOOLSETS: settings.DISCORD_TOOLSETS.filter(
        (toolset) => !GATEWAY_TOOLSETS.has(toolset),
      ),
    },
    config: config === undefined ? undefined : parseConfig(config),
    env: stringEnv,
    audit: undefined,
    warn,
    transport: 'http',
    toolContext: () =>
      withoutGatewayStore('Gateway tools need discord-cli gateway on the same machine.'),
  })
  return createHttpApp({
    createServer,
    bearerToken,
    host: SERVERLESS_HOST,
    allowedHosts: settings.DISCORD_MCP_ALLOWED_HOSTS,
  })
}
