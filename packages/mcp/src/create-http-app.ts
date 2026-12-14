import { createMcpHonoApp } from '@modelcontextprotocol/hono'
import { createMcpHandler, type McpServer } from '@modelcontextprotocol/server'
import { bearerAuth } from 'hono/bearer-auth'

/**
 * Decides whether a request may reach `/mcp`, and who sent it. `null` refuses
 * the request with 401. The body has already been read, so look at headers only.
 */
export type Authorize = (request: Request) => Promise<{ subject: string } | null>

export type HttpAppOptions = {
  /**
   * Builds a fresh MCP server; one is made per request, since the endpoint is
   * stateless. `subject` is who `authorize` said sent the request.
   */
  createServer: (subject: string | undefined) => McpServer
  /** Interface the server binds to; a loopback host turns on Host and Origin checks. */
  host: string
  /** Hostnames the Host header may name, on any port; given, they replace the loopback check. */
  allowedHosts?: readonly string[]
} & (
  | {
      /** Clients must send `Authorization: Bearer <token>` to reach `/mcp`. */
      bearerToken: string
    }
  | { authorize: Authorize }
)

/**
 * Builds the Hono app that serves MCP over Streamable HTTP: `/mcp` behind a
 * Bearer token or the caller's `authorize`, stateless, and `/health` without
 * auth. The app is plain `fetch`, so the Node server and serverless hosts can
 * both run it.
 *
 * @example
 * const app = createHttpApp({ createServer, bearerToken: process.env.TOKEN, host: '127.0.0.1' })
 * serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 3000 })
 */
export const createHttpApp = ({ createServer, host, allowedHosts, ...auth }: HttpAppOptions) => {
  const app = createMcpHonoApp({ host, allowedHosts: allowedHosts && [...allowedHosts] })
  app.get('/health', (c) => c.json({ ok: true }))
  const authorize = 'authorize' in auth ? auth.authorize : undefined
  if ('bearerToken' in auth) app.use('/mcp', bearerAuth({ token: auth.bearerToken }))
  // The handler hands authInfo to the server factory untouched, which is how the subject reaches it.
  const handler = createMcpHandler(({ authInfo }) => createServer(authInfo?.clientId))
  app.all('/mcp', async (c) => {
    const caller = authorize && (await authorize(c.req.raw))
    if (caller === null) return c.json({ error: 'Unauthorized' }, 401)
    // createMcpHonoApp stores the parsed JSON body but types its app without that variable.
    const { parsedBody } = c.var as { parsedBody?: unknown }
    return handler.fetch(c.req.raw, {
      parsedBody,
      authInfo: caller && { token: '', clientId: caller.subject, scopes: [] },
    })
  })
  return app
}
