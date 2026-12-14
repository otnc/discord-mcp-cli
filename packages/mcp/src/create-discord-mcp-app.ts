import { parseConfig, withoutGatewayStore } from '@djsk/discord-mcp-cli-core'
import type { AuditEntry } from './create-discord-mcp-server'
import { type Authorize, createHttpApp } from './create-http-app'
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
  /**
   * Decides who may reach `/mcp`, in place of the `DISCORD_MCP_HTTP_TOKEN`
   * check, such as when the app sits behind an OAuth provider that has already
   * signed the user in. Return `{ subject }` naming the caller, or `null` to
   * answer 401. The body has already been read, so look at headers only.
   */
  authorize?: Authorize
  /**
   * Receives an entry for every call of a write or destructive tool, refused
   * ones included, and of read tools with `DISCORD_MCP_AUDIT_READS`, such as
   * to log it for Workers Logs. A failure is reported through `console.warn`
   * and does not change the result of the call.
   */
  audit?: (entry: AuditEntry & { time: string }) => void | Promise<void>
}

/**
 * Builds the discord-mcp Streamable HTTP server as a Hono app, for hosts that
 * call `fetch`, such as Cloudflare Workers and Vercel. It serves `/mcp` behind
 * the bearer token in `DISCORD_MCP_HTTP_TOKEN` or the given `authorize`,
 * statelessly, and `/health`.
 * Everything comes from `env` and `config`; nothing is read from files, and
 * nothing needs Node APIs.
 *
 * Throws when a setting or the config is invalid, when neither
 * `DISCORD_MCP_HTTP_TOKEN` nor `authorize` is given, or when
 * `DISCORD_MCP_AUDIT_LOG` is set, since that names a local file; pass
 * `audit` instead. A profile that cannot be selected
 * only warns through `console.warn`; tool calls then report what is missing.
 * The `inbox` and `interactions` toolsets read the Gateway daemon's local
 * store, so they are left out with a warning.
 *
 * @example
 * // Cloudflare Workers
 * import { env } from 'cloudflare:workers'
 * import { createDiscordMcpApp } from '@djsk/discord-mcp'
 * export default createDiscordMcpApp({ env })
 *
 * @example
 * // Behind an OAuth provider that puts the signed-in user in a header
 * createDiscordMcpApp({
 *   env,
 *   authorize: async (request) => {
 *     const user = request.headers.get('x-user-id')
 *     return user === null ? null : { subject: user }
 *   },
 *   audit: (entry) => console.log(JSON.stringify(entry)),
 * })
 */
export const createDiscordMcpApp = ({ env, config, authorize, audit }: DiscordMcpAppOptions) => {
  const stringEnv = Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  )
  const settings = parseSettings(stringEnv)
  const auth = (() => {
    if (authorize !== undefined) return { authorize }
    const bearerToken = settings.DISCORD_MCP_HTTP_TOKEN
    if (bearerToken === undefined) {
      throw new Error(
        'Set DISCORD_MCP_HTTP_TOKEN to a random token of at least 32 characters, or pass authorize.',
      )
    }
    return { bearerToken }
  })()
  if (settings.DISCORD_MCP_AUDIT_LOG !== undefined) {
    throw new Error(
      'DISCORD_MCP_AUDIT_LOG names a local file, which createDiscordMcpApp does not write. Unset it, and pass audit instead.',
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
    // A failed audit write must not hide the result of a Discord call that already happened.
    audit: audit && {
      record: async (entry) => {
        try {
          await audit({ time: new Date().toISOString(), ...entry })
        } catch (error) {
          warn(`Could not record the audit entry: ${(error as Error).message}`)
        }
      },
    },
    warn,
    transport: 'http',
    toolContext: () =>
      withoutGatewayStore('Gateway tools need discord-cli gateway on the same machine.'),
  })
  return createHttpApp({
    ...auth,
    createServer,
    host: SERVERLESS_HOST,
    allowedHosts: settings.DISCORD_MCP_ALLOWED_HOSTS,
  })
}
