import {
  allTools,
  DiscordApiError,
  type DiscordTool,
  defaultTools,
  defineTool,
  type RestClient,
  withoutGatewayStore,
} from '@djsk/discord-mcp-cli-core'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createDiscordMcpServer } from './create-discord-mcp-server'

const CHANNEL = '123456789012345678'

const connect = async (
  profileType: 'bot' | 'user' | 'webhook' = 'bot',
  tools: readonly DiscordTool[] = defaultTools,
  check: (...args: unknown[]) => Promise<void> = async () => undefined,
  audit?: { record: (entry: Record<string, unknown>) => Promise<void> },
  auditReads = false,
  answer?: (message: string) => { action: 'accept' | 'decline'; content?: { confirm: boolean } },
) => {
  const request = vi.fn(async (): Promise<unknown> => ({ id: '1', content: 'hi' }))
  const get = vi.fn(async (profile?: string) => ({
    name: profile ?? 'main',
    profileType,
    rest: { request } as unknown as RestClient,
    context: withoutGatewayStore('No Gateway store in this test'),
  }))
  const server = createDiscordMcpServer({
    version: '0.0.0',
    tools,
    clients: { get },
    guard: { check: vi.fn(check) },
    audit,
    auditReads,
  })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client(
    { name: 'test', version: '0.0.0' },
    answer ? { capabilities: { elicitation: { form: {} } } } : {},
  )
  if (answer) {
    client.setRequestHandler('elicitation/create', async (elicitation) =>
      answer(elicitation.params.message),
    )
  }
  await client.connect(clientTransport)
  return { client, request, get }
}

const text = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { type: string; text: string }[])[0].text

describe('createDiscordMcpServer', () => {
  it('lists the tools with a profile argument and behaviour hints', async () => {
    const { client } = await connect()
    const { tools } = await client.listTools()
    const deleteTool = tools.find((tool) => tool.name === 'discord_delete_message')
    expect(deleteTool?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true })
    expect(deleteTool?.inputSchema.properties).toHaveProperty('profile')
    expect(tools.find((tool) => tool.name === 'discord_get_messages')?.annotations).toMatchObject({
      readOnlyHint: true,
    })
  })

  it('describes the input of every curated tool as an object schema', async () => {
    const { client } = await connect('bot', allTools)
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(allTools.length)
    for (const tool of tools) expect(tool.inputSchema.type).toBe('object')
  })

  it('runs a tool with the requested profile and returns the response as JSON', async () => {
    const { client, request, get } = await connect()
    const result = await client.callTool({
      name: 'discord_send_message',
      arguments: { channel_id: CHANNEL, content: 'hi', profile: 'other-bot' },
    })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(text(result))).toEqual([{ id: '1', content: 'hi' }])
    expect(get).toHaveBeenCalledWith('other-bot')
    expect(request).toHaveBeenCalledWith('POST', `/channels/${CHANNEL}/messages`, expect.anything())
  })

  it('rejects an argument that is not a snowflake before calling Discord', async () => {
    const { client, request } = await connect()
    const result = await client.callTool({
      name: 'discord_get_channel',
      arguments: { channel_id: '../users/@me' },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toMatch(/^Input validation error: .*channel_id/)
    expect(request).not.toHaveBeenCalled()
  })

  it('refuses a call whose profile type the tool does not support', async () => {
    const { client, request } = await connect('webhook')
    const result = await client.callTool({
      name: 'discord_get_channel',
      arguments: { channel_id: CHANNEL },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toBe(
      'discord_get_channel does not work with the webhook profile main. It needs a bot or user profile.',
    )
    expect(request).not.toHaveBeenCalled()
  })

  it('refuses a call the guard rejects, before Discord is called', async () => {
    const check = async () => {
      throw new Error('Channel 1 is outside the allowed guilds and channels.')
    }
    const { client, request } = await connect('bot', defaultTools, check)
    const result = await client.callTool({
      name: 'discord_get_channel',
      arguments: { channel_id: CHANNEL },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toBe('Channel 1 is outside the allowed guilds and channels.')
    expect(request).not.toHaveBeenCalled()
  })

  it('does not ask the guard about webhook profiles', async () => {
    const check = async () => {
      throw new Error('refused')
    }
    const { client } = await connect('webhook', defaultTools, check)
    const result = await client.callTool({ name: 'discord_get_webhook', arguments: {} })
    expect(result.isError).toBeFalsy()
  })

  it('records write calls in the audit log, refused ones included, and skips reads', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    let refuse = false
    const check = async () => {
      if (refuse) throw new Error('Channel 1 is outside the allowed guilds and channels.')
    }
    const { client } = await connect('bot', defaultTools, check, { record })
    await client.callTool({ name: 'discord_get_channel', arguments: { channel_id: CHANNEL } })
    await client.callTool({
      name: 'discord_send_message',
      arguments: { channel_id: CHANNEL, content: 'hi' },
    })
    refuse = true
    await client.callTool({
      name: 'discord_delete_message',
      arguments: { channel_id: CHANNEL, message_id: CHANNEL },
    })
    expect(record.mock.calls.map(([entry]) => entry)).toEqual([
      {
        tool: 'discord_send_message',
        profile: 'main',
        profileType: 'bot',
        access: 'write',
        input: { channel_id: CHANNEL, content: 'hi' },
        outcome: 'ok',
      },
      {
        tool: 'discord_delete_message',
        profile: 'main',
        profileType: 'bot',
        access: 'destructive',
        input: { channel_id: CHANNEL, message_id: CHANNEL },
        outcome: 'error',
        error: 'Channel 1 is outside the allowed guilds and channels.',
      },
    ])
  })

  it('records read calls too when asked to', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    const { client } = await connect('bot', defaultTools, undefined, { record }, true)
    await client.callTool({ name: 'discord_get_channel', arguments: { channel_id: CHANNEL } })
    expect(record.mock.calls.map(([entry]) => entry)).toEqual([
      {
        tool: 'discord_get_channel',
        profile: 'main',
        profileType: 'bot',
        access: 'read',
        input: { channel_id: CHANNEL },
        outcome: 'ok',
      },
    ])
  })

  describe('a tool that needs confirmation', () => {
    const redeem = defineTool({
      name: 'test_redeem',
      command: ['test', 'redeem'],
      toolset: 'default',
      title: 'Redeem',
      description: 'Redeem a code.',
      profileTypes: ['user'],
      access: 'write',
      routes: ['POST /entitlements/gift-codes/{code}/redeem'],
      input: { code: z.string() },
      confirmation: ({ code }) => `Redeem gift code ${code}?`,
      run: (rest, { code }) => rest.request('POST', `/entitlements/gift-codes/${code}/redeem`),
    })
    const call = (client: Client) =>
      client.callTool({ name: 'test_redeem', arguments: { code: 'abc' } })

    it('asks the person first, and sends the request once they agree', async () => {
      const answer = vi.fn(() => ({ action: 'accept' as const, content: { confirm: true } }))
      const { client, request } = await connect(
        'user',
        [redeem],
        undefined,
        undefined,
        false,
        answer,
      )
      const result = await call(client)
      expect(answer).toHaveBeenCalledWith('Redeem gift code abc?')
      expect(result.isError).toBeFalsy()
      expect(request).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['declines', { action: 'decline' as const }],
      ['unticks the box', { action: 'accept' as const, content: { confirm: false } }],
    ])('sends nothing when the person %s, and records the refusal', async (_, reply) => {
      const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
      const { client, request } = await connect(
        'user',
        [redeem],
        undefined,
        { record },
        false,
        () => reply,
      )
      const result = await call(client)
      expect(result.isError).toBe(true)
      expect(text(result)).toBe('test_redeem was not confirmed, so nothing was sent.')
      expect(request).not.toHaveBeenCalled()
      expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['error'])
    })

    it('sends nothing when the client cannot ask the person', async () => {
      const { client, request } = await connect('user', [redeem])
      const outcome = await call(client).catch((error: unknown) => error)
      expect(outcome instanceof Error || (outcome as { isError?: boolean }).isError).toBe(true)
      expect(request).not.toHaveBeenCalled()
    })
  })

  it('reports a Discord error as a tool error', async () => {
    const { client, request } = await connect()
    request.mockRejectedValueOnce(
      new DiscordApiError('GET /channels/:id', 403, 50001, undefined, 'Missing Access'),
    )
    const result = await client.callTool({
      name: 'discord_get_channel',
      arguments: { channel_id: CHANNEL },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toBe('GET /channels/:id failed with 403 (code 50001): Missing Access')
  })
})
