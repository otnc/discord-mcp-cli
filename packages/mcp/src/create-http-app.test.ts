import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createHttpApp } from './create-http-app'

const TOKEN = 'a-long-enough-test-token-0123456789'

const createServer = () => {
  const server = new McpServer({ name: 'test', version: '0.0.0' })
  server.registerTool(
    'echo',
    { inputSchema: z.object({ text: z.string() }) },
    async ({ text }) => ({
      content: [{ type: 'text', text }],
    }),
  )
  return server
}

const app = createHttpApp({ createServer, bearerToken: TOKEN, host: '127.0.0.1' })

/** Sends a request to the app the way Node's HTTP server would, with a Host header. */
const send = async (url: string | URL, init: RequestInit = {}, to = app) => {
  const target = new URL(url)
  const headers = new Headers(init.headers)
  headers.set('host', target.host)
  return to.request(target.href, { ...init, headers })
}

const connect = async (token: string) => {
  const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: send,
  })
  const client = new Client({ name: 'test', version: '0.0.0' })
  await client.connect(transport)
  return client
}

describe('createHttpApp', () => {
  it('answers the health check without a token', async () => {
    const response = await send('http://127.0.0.1/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
  })

  it.each([
    ['no token', {}],
    ['a wrong token', { Authorization: 'Bearer wrong' }],
  ])('refuses /mcp with %s', async (_case, headers) => {
    const response = await send('http://127.0.0.1/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(response.status).toBe(401)
  })

  it('serves MCP to a client with the token, one server per request', async () => {
    const client = await connect(TOKEN)
    const { tools } = await client.listTools()
    expect(tools.map((tool) => tool.name)).toEqual(['echo'])
    const result = await client.callTool({ name: 'echo', arguments: { text: 'hi' } })
    expect(result.content).toEqual([{ type: 'text', text: 'hi' }])
    await client.close()
  })

  it('refuses a request whose Host is not loopback when bound to loopback', async () => {
    const response = await send('http://attacker.example/mcp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: '{}',
    })
    expect(response.status).toBe(403)
  })

  it('accepts only the allowed hosts, on any port, when they are given', async () => {
    const exposed = createHttpApp({
      createServer,
      bearerToken: TOKEN,
      host: '0.0.0.0',
      allowedHosts: ['mcp.example.com'],
    })
    expect((await send('http://mcp.example.com:8443/health', {}, exposed)).status).toBe(200)
    expect((await send('http://other.example/health', {}, exposed)).status).toBe(403)
  })
})
