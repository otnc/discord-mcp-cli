import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDiscordMcpApp } from './create-discord-mcp-app'

const TOKEN = 'a-long-enough-test-token-0123456789'
const PUBLIC_URL = 'https://discord-mcp.example.workers.dev/mcp'

type App = ReturnType<typeof createDiscordMcpApp>

/** Sends a request to the app with the Host header a serverless host would pass on. */
const send =
  (app: App) =>
  async (url: string | URL | Request, init: RequestInit = {}) => {
    const target = new URL(url instanceof Request ? url.url : url)
    const headers = new Headers(init.headers)
    headers.set('host', target.host)
    return app.request(target.href, { ...init, headers })
  }

const connect = async (app: App) => {
  const client = new Client({ name: 'test', version: '0.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(PUBLIC_URL), {
      requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
      fetch: send(app),
    }),
  )
  return client
}

const toolNames = async (app: App) => {
  const client = await connect(app)
  const { tools } = await client.listTools()
  await client.close()
  return tools.map((tool) => tool.name)
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('createDiscordMcpApp', () => {
  it('serves the tools the env chooses on a public hostname, ignoring bindings', async () => {
    const app = createDiscordMcpApp({
      env: {
        DISCORD_MCP_HTTP_TOKEN: TOKEN,
        DISCORD_BOT_TOKEN: 'bot-token',
        DISCORD_TOOLSETS: 'default,moderation',
        CACHE: { get: () => undefined },
      },
    })
    const names = await toolNames(app)
    expect(names).toContain('discord_ban_member')
    expect(names).toContain('discord_send_message')
  })

  it('sends tool calls with the token from env', async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: '1', username: 'bot' }))
    vi.stubGlobal('fetch', fetchMock)
    const app = createDiscordMcpApp({
      env: { DISCORD_MCP_HTTP_TOKEN: TOKEN, DISCORD_BOT_TOKEN: 'bot-token' },
    })
    const client = await connect(app)
    await client.callTool({ name: 'discord_get_current_user', arguments: {} })
    await client.close()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit]
    expect(String(url)).toBe('https://discord.com/api/v10/users/@me')
    expect(new Headers(init.headers).get('authorization')).toBe('Bot bot-token')
  })

  it('takes profiles from config text, with credentials from env', async () => {
    const config = `{
      // the webhook for alerts
      "profiles": { "alerts": { "type": "webhook", "url": { "env": "ALERTS_URL" } } },
    }`
    const app = createDiscordMcpApp({
      env: {
        DISCORD_MCP_HTTP_TOKEN: TOKEN,
        DISCORD_PROFILE: 'alerts',
        ALERTS_URL: 'https://discord.com/api/webhooks/123456789012345678/abc',
      },
      config,
    })
    const names = await toolNames(app)
    expect(names).toContain('discord_execute_webhook')
    expect(names).not.toContain('discord_list_guilds')
  })

  it('refuses a Host outside DISCORD_MCP_ALLOWED_HOSTS', async () => {
    const app = createDiscordMcpApp({
      env: {
        DISCORD_MCP_HTTP_TOKEN: TOKEN,
        DISCORD_BOT_TOKEN: 'bot-token',
        DISCORD_MCP_ALLOWED_HOSTS: 'mcp.example.com',
      },
    })
    const response = await send(app)(PUBLIC_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(response.status).toBe(403)
  })

  it('warns and still serves when no profile can be selected', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const app = createDiscordMcpApp({ env: { DISCORD_MCP_HTTP_TOKEN: TOKEN } })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('discord-mcp: No profile selected'))
    expect(await toolNames(app)).toContain('discord_send_message')
  })

  it.each([
    ['without DISCORD_MCP_HTTP_TOKEN', { DISCORD_BOT_TOKEN: 'x' }, /DISCORD_MCP_HTTP_TOKEN/],
    [
      'with DISCORD_MCP_AUDIT_LOG, a local file',
      { DISCORD_MCP_HTTP_TOKEN: TOKEN, DISCORD_MCP_AUDIT_LOG: 'audit.jsonl' },
      /DISCORD_MCP_AUDIT_LOG/,
    ],
    [
      'with an invalid setting',
      { DISCORD_MCP_HTTP_TOKEN: TOKEN, DISCORD_TOOLSETS: 'nope' },
      /DISCORD_TOOLSETS/,
    ],
  ])('refuses to start %s', (_case, env, message) => {
    expect(() => createDiscordMcpApp({ env })).toThrow(message)
  })
})
