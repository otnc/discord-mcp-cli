import { createMcpHonoApp } from '@modelcontextprotocol/hono'
import { createMcpHandler, type McpServer } from '@modelcontextprotocol/server'
import { bearerAuth } from 'hono/bearer-auth'

export type HttpAppOptions = {
  /** Builds a fresh MCP server; one is made per request, since the endpoint is stateless. */
  createServer: () => McpServer
  /** Clients must send `Authorization: Bearer <token>` to reach `/mcp`. */
  bearerToken: string
  /** Interface the server binds to; a loopback host turns on Host and Origin checks. */
  host: string
  /** Hostnames the Host header may name, on any port; given, they replace the loopback check. */
  allowedHosts?: readonly string[]
}

/**
 * Builds the Hono app that serves MCP over Streamable HTTP: `/mcp` behind a
 * Bearer token, stateless, and `/health` without auth. The app is plain
 * `fetch`, so the Node server and serverless hosts can both run it.
 *
 * @example
 * const app = createHttpApp({ createServer, bearerToken: process.env.TOKEN, host: '127.0.0.1' })
 * serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 3000 })
 */
export const createHttpApp = ({
  createServer,
  bearerToken,
  host,
  allowedHosts,
}: HttpAppOptions) => {
  const app = createMcpHonoApp({ host, allowedHosts: allowedHosts && [...allowedHosts] })
  app.get('/health', (c) => c.json({ ok: true }))
  app.use('/mcp', bearerAuth({ token: bearerToken }))
  const handler = createMcpHandler(() => createServer())
  app.all('/mcp', async (c) => {
    // createMcpHonoApp stores the parsed JSON body but types its app without that variable.
    const { parsedBody } = c.var as { parsedBody?: unknown }
    return handler.fetch(c.req.raw, { parsedBody })
  })
  return app
}
