import { DiscordApiError, type RestClient } from '@djsk/discord-mcp-cli-core'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { createDiscordMcpServer } from './create-discord-mcp-server'
import { allTools } from './tools/all-tools'
import { defaultTools } from './tools/default-tools'
import type { DiscordTool } from './tools/define-tool'

const CHANNEL = '123456789012345678'

const connect = async (
  profileType: 'bot' | 'user' | 'webhook' = 'bot',
  tools: readonly DiscordTool[] = defaultTools,
  check: (...args: unknown[]) => Promise<void> = async () => undefined,
) => {
  const request = vi.fn(async (): Promise<unknown> => ({ id: '1', content: 'hi' }))
  const get = vi.fn(async (profile?: string) => ({
    name: profile ?? 'main',
    profileType,
    rest: { request } as unknown as RestClient,
  }))
  const server = createDiscordMcpServer({
    version: '0.0.0',
    tools,
    clients: { get },
    guard: { check: vi.fn(check) },
  })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '0.0.0' })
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
