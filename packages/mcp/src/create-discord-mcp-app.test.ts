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

const connect = async (
  app: App,
  answer?: (message: string) => { action: 'accept' | 'decline'; content?: { confirm: boolean } },
  headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` },
) => {
  const client = new Client(
    { name: 'test', version: '0.0.0' },
    answer
      ? {
          capabilities: { elicitation: { form: {} } },
          versionNegotiation: { mode: { pin: '2026-07-28' } },
        }
      : {},
  )
  if (answer) {
    client.setRequestHandler('elicitation/create', async (elicitation) =>
      answer(elicitation.params.message),
    )
  }
  await client.connect(
    new StreamableHTTPClientTransport(new URL(PUBLIC_URL), {
      requestInit: { headers },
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

  it('limits the mentions of sent messages to DISCORD_MCP_ALLOWED_MENTIONS', async () => {
    const fetchMock = vi.fn(async () => Response.json({ id: '1', channel_id: '2' }))
    vi.stubGlobal('fetch', fetchMock)
    const app = createDiscordMcpApp({
      env: {
        DISCORD_MCP_HTTP_TOKEN: TOKEN,
        DISCORD_BOT_TOKEN: 'bot-token',
        DISCORD_MCP_ALLOWED_MENTIONS: 'users',
      },
    })
    const client = await connect(app)
    await client.callTool({
      name: 'discord_send_message',
      arguments: { channel_id: '123456789012345678', content: '@everyone' },
    })
    await client.close()
    const [, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({
      content: '@everyone',
      allowed_mentions: { parse: ['users'], replied_user: true },
    })
  })

  describe('a destructive call', () => {
    const CHANNEL = '123456789012345678'
    const MESSAGE = '223456789012345678'
    const deleteMessage = {
      name: 'discord_delete_message',
      arguments: { channel_id: CHANNEL, message_id: MESSAGE },
    }
    const discordCalls = () => {
      const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }

    it('asks the person first by default, and sends once they agree', async () => {
      const fetchMock = discordCalls()
      const app = createDiscordMcpApp({
        env: { DISCORD_MCP_HTTP_TOKEN: TOKEN, DISCORD_BOT_TOKEN: 'bot-token' },
      })
      const answer = vi.fn(() => ({ action: 'accept' as const, content: { confirm: true } }))
      const client = await connect(app, answer)
      const result = await client.callTool(deleteMessage)
      await client.close()
      expect(answer).toHaveBeenCalledTimes(1)
      expect(result.isError).toBeFalsy()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('sends nothing when the client cannot ask the person', async () => {
      const fetchMock = discordCalls()
      const app = createDiscordMcpApp({
        env: { DISCORD_MCP_HTTP_TOKEN: TOKEN, DISCORD_BOT_TOKEN: 'bot-token' },
      })
      const client = await connect(app)
      await client.callTool(deleteMessage).catch(() => undefined)
      await client.close()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('sends without asking with DISCORD_MCP_CONFIRM=off', async () => {
      const fetchMock = discordCalls()
      const app = createDiscordMcpApp({
        env: {
          DISCORD_MCP_HTTP_TOKEN: TOKEN,
          DISCORD_BOT_TOKEN: 'bot-token',
          DISCORD_MCP_CONFIRM: 'off',
        },
      })
      const client = await connect(app)
      await client.callTool(deleteMessage)
      await client.close()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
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

  it('serves only the tools DISCORD_MCP_TOOLS names, and warns about named tools it cannot serve', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const app = createDiscordMcpApp({
      env: {
        DISCORD_MCP_HTTP_TOKEN: TOKEN,
        DISCORD_BOT_TOKEN: 'bot-token',
        DISCORD_MCP_TOOLS: 'discord_send_message,discord_get_messages,discord_ban_member',
        DISCORD_MCP_DISABLED_TOOLS: 'discord_get_messages',
      },
    })
    expect(await toolNames(app)).toEqual(['discord_send_message'])
    expect(warn).toHaveBeenCalledWith(
      'discord-mcp: DISCORD_MCP_TOOLS names discord_ban_member, which the other settings leave out: its toolset is not enabled, it does not work with the server profile type, or read-only mode or DISCORD_MCP_DISABLED_TOOLS removes it.',
    )
    expect(warn.mock.calls.map(([message]) => String(message).split(',')[0])).toEqual([
      'discord-mcp: DISCORD_MCP_TOOLS names discord_get_messages',
      'discord-mcp: DISCORD_MCP_TOOLS names discord_ban_member',
    ])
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

  describe('with an authorize step and an audit callback from the caller', () => {
    const authorize = async (request: Request) => {
      const user = request.headers.get('x-user')
      return user === null ? null : { subject: user }
    }
    const initialize = (headers: Record<string, string>) =>
      send(app())(PUBLIC_URL, {
        method: 'POST',
        headers: {
          ...headers,
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 'test', version: '0' },
          },
        }),
      })
    const app = (audit?: (entry: Record<string, unknown>) => void) =>
      createDiscordMcpApp({ env: { DISCORD_BOT_TOKEN: 'bot-token' }, authorize, audit })

    it('serves only the requests authorize accepts, without DISCORD_MCP_HTTP_TOKEN', async () => {
      expect((await initialize({})).status).toBe(401)
      expect((await initialize({ Authorization: `Bearer ${TOKEN}` })).status).toBe(401)
      expect((await initialize({ 'x-user': 'alice' })).status).toBe(200)
    })

    it('records write calls with the subject authorize gave, and skips reads', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ id: '1', channel_id: '2' })),
      )
      const audit = vi.fn()
      const client = await connect(app(audit), undefined, { 'x-user': 'alice' })
      await client.callTool({ name: 'discord_get_current_user', arguments: {} })
      await client.callTool({
        name: 'discord_send_message',
        arguments: { channel_id: '123456789012345678', content: 'hi' },
      })
      await client.close()
      expect(audit.mock.calls).toEqual([
        [
          expect.objectContaining({
            subject: 'alice',
            tool: 'discord_send_message',
            outcome: 'ok',
            time: expect.any(String),
          }),
        ],
      ])
    })

    it('still returns the result when the audit callback fails, and warns', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ id: '1', channel_id: '2' })),
      )
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const client = await connect(
        app(() => {
          throw new Error('sink down')
        }),
        undefined,
        { 'x-user': 'alice' },
      )
      const result = await client.callTool({
        name: 'discord_send_message',
        arguments: { channel_id: '123456789012345678', content: 'hi' },
      })
      await client.close()
      expect(result.isError).toBeFalsy()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('sink down'))
    })
  })
})
