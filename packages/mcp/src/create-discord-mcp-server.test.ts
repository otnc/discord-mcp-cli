import {
  allTools,
  createMfaVerifier,
  DiscordApiError,
  defaultTools,
  defineTool,
  MfaRequiredError,
  type RestClient,
  withoutGatewayStore,
} from '@djsk/discord-mcp-cli-core'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { type ConfirmSettings, createDiscordMcpServer } from './create-discord-mcp-server'
import type { McpTool } from './tools/mcp-tool'
import { restTool } from './tools/rest-tool'

const CHANNEL = '123456789012345678'

type ConnectOptions = {
  profileType?: 'bot' | 'user' | 'webhook'
  tools?: readonly McpTool[]
  check?: (...args: unknown[]) => Promise<void>
  audit?: { record: (entry: Record<string, unknown>) => Promise<void> }
  auditReads?: boolean
  confirm?: ConfirmSettings
  answer?: (message: string) => {
    action: 'accept' | 'decline'
    content?: Record<string, string | boolean>
  }
  fixedArguments?: ReadonlyMap<string, Readonly<Record<string, unknown>>>
}

const connect = async ({
  profileType = 'bot',
  tools = defaultTools,
  check = async () => undefined,
  audit,
  auditReads = false,
  confirm = { mode: 'off', writes: false },
  answer,
  fixedArguments,
}: ConnectOptions = {}) => {
  const request = vi.fn(
    async (..._args: unknown[]): Promise<unknown> => ({ id: '1', content: 'hi' }),
  )
  const rest = { request } as unknown as RestClient
  const mfaVerifier = createMfaVerifier(rest)
  const get = vi.fn(async (profile?: string) => ({
    name: profile ?? 'main',
    profileType,
    rest,
    mfaVerifier: () => mfaVerifier,
    context: withoutGatewayStore('No Gateway store in this test'),
  }))
  const server = createDiscordMcpServer({
    version: '0.0.0',
    tools,
    clients: { get },
    guard: { check: vi.fn(check) },
    audit,
    auditReads,
    confirm,
    fixedArguments,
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
    const { client } = await connect({ tools: allTools })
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
    const { client, request } = await connect({ profileType: 'webhook' })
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
    const { client, request } = await connect({ check })
    const result = await client.callTool({
      name: 'discord_get_channel',
      arguments: { channel_id: CHANNEL },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toBe('Channel 1 is outside the allowed guilds and channels.')
    expect(request).not.toHaveBeenCalled()
  })

  describe('with fixed arguments', () => {
    const GUILD = '223456789012345678'
    const fixedArguments = new Map([['discord_get_guild', { guild_id: GUILD }]])

    it('leaves the fixed arguments out of the tool schema', async () => {
      const { client } = await connect({ fixedArguments })
      const { tools } = await client.listTools()
      const getGuild = tools.find((tool) => tool.name === 'discord_get_guild')
      expect(getGuild?.inputSchema.properties).not.toHaveProperty('guild_id')
      expect(getGuild?.inputSchema.required ?? []).not.toContain('guild_id')
    })

    it('fills them in, over what the caller sent, before the guard checks the call', async () => {
      const check = vi.fn(async () => undefined)
      const { client, request } = await connect({ fixedArguments, check })
      const result = await client.callTool({
        name: 'discord_get_guild',
        arguments: { guild_id: '323456789012345678' },
      })
      expect(result.isError).toBeFalsy()
      expect(check).toHaveBeenCalledWith(expect.anything(), 'discord_get_guild', {
        guild_id: GUILD,
      })
      expect(request).toHaveBeenCalledWith('GET', `/guilds/${GUILD}`, expect.anything())
    })
  })

  it('does not ask the guard about webhook profiles', async () => {
    const check = async () => {
      throw new Error('refused')
    }
    const { client } = await connect({ profileType: 'webhook', check })
    const result = await client.callTool({ name: 'discord_get_webhook', arguments: {} })
    expect(result.isError).toBeFalsy()
  })

  it('records write calls in the audit log, refused ones included, and skips reads', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    let refuse = false
    const check = async () => {
      if (refuse) throw new Error('Channel 1 is outside the allowed guilds and channels.')
    }
    const { client } = await connect({ check, audit: { record } })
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

  it('records the resolved profile when its type cannot run the tool, still skipping reads', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    const { client, request } = await connect({
      profileType: 'webhook',
      tools: allTools.filter((tool) =>
        ['discord_get_channel', 'discord_delete_channel'].includes(tool.name),
      ),
      audit: { record },
    })
    await client.callTool({ name: 'discord_get_channel', arguments: { channel_id: CHANNEL } })
    const result = await client.callTool({
      name: 'discord_delete_channel',
      arguments: { channel_id: CHANNEL },
    })
    expect(result.isError).toBe(true)
    expect(text(result)).toContain('does not work with the webhook profile main')
    expect(request).not.toHaveBeenCalled()
    expect(record.mock.calls.map(([entry]) => entry)).toEqual([
      {
        tool: 'discord_delete_channel',
        profile: 'main',
        profileType: 'webhook',
        access: 'destructive',
        input: { channel_id: CHANNEL },
        outcome: 'error',
        error: text(result),
      },
    ])
  })

  describe('with credentials and files in the arguments', () => {
    const tool = defineTool({
      name: 'discord_test_credentials',
      toolset: 'guild-admin',
      command: ['test', 'credentials'],
      title: 'Test',
      description: 'Test',
      profileTypes: ['bot'],
      access: 'destructive',
      routes: ['PUT /guilds/{guild_id}/members/{user_id}'],
      input: {
        access_token: z.string(),
        users: z.array(z.object({ external_auth_token: z.string(), name: z.string() })),
        avatar: z.string(),
      },
      run: async () => undefined,
    })
    const args = {
      access_token: 'oauth-secret',
      users: [{ external_auth_token: 'provider-secret', name: 'Wumpus' }],
      avatar: 'data:image/png;base64,UE5HUE5H',
    }

    it('records a failed profile lookup without a type or unredacted input', async () => {
      const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
      const { client, get, request } = await connect({ tools: [tool], audit: { record } })
      get.mockRejectedValueOnce(new Error('Unknown profile missing.'))
      const result = await client.callTool({
        name: tool.name,
        arguments: { ...args, profile: 'missing' },
      })
      expect(result.isError).toBe(true)
      expect(text(result)).toBe('Unknown profile missing.')
      expect(request).not.toHaveBeenCalled()
      expect(record).toHaveBeenCalledTimes(1)
      expect(record.mock.calls[0][0]).toStrictEqual({
        tool: tool.name,
        profile: 'missing',
        access: 'destructive',
        input: {
          access_token: '[redacted]',
          users: [{ external_auth_token: '[redacted]', name: 'Wumpus' }],
          avatar: '[image/png data, 6 bytes]',
        },
        outcome: 'error',
        error: 'Unknown profile missing.',
      })
    })

    it('leaves their values out of the audit log', async () => {
      const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
      const { client } = await connect({ tools: [tool], audit: { record } })
      await client.callTool({ name: tool.name, arguments: args })
      expect(record.mock.calls[0][0].input).toEqual({
        access_token: '[redacted]',
        users: [{ external_auth_token: '[redacted]', name: 'Wumpus' }],
        avatar: '[image/png data, 6 bytes]',
      })
    })

    it('leaves their values out of the question a person confirms', async () => {
      const answer = vi.fn((_message: string) => ({
        action: 'accept' as const,
        content: { confirm: true },
      }))
      const { client } = await connect({
        tools: [tool],
        confirm: { mode: 'elicit', writes: false },
        answer,
      })
      await client.callTool({ name: tool.name, arguments: args })
      expect(answer.mock.calls[0][0]).toContain('Wumpus')
      expect(answer.mock.calls[0][0]).not.toMatch(/secret|UE5H/)
    })
  })

  it('records a missing default profile for reads when asked to audit them', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    const { client, get, request } = await connect({ audit: { record }, auditReads: true })
    get.mockRejectedValueOnce(new Error('No profile selected.'))
    await client.callTool({ name: 'discord_get_channel', arguments: { channel_id: CHANNEL } })
    expect(request).not.toHaveBeenCalled()
    expect(record.mock.calls.map(([entry]) => entry)).toStrictEqual([
      {
        tool: 'discord_get_channel',
        profile: '(default)',
        access: 'read',
        input: { channel_id: CHANNEL },
        outcome: 'error',
        error: 'No profile selected.',
      },
    ])
  })

  it('records read calls too when asked to', async () => {
    const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
    const { client } = await connect({ audit: { record }, auditReads: true })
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
      const { client, request } = await connect({ profileType: 'user', tools: [redeem], answer })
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
      const { client, request } = await connect({
        profileType: 'user',
        tools: [redeem],
        audit: { record },
        answer: () => reply,
      })
      const result = await call(client)
      expect(result.isError).toBe(true)
      expect(text(result)).toBe('test_redeem was not confirmed, so nothing was sent.')
      expect(request).not.toHaveBeenCalled()
      expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['error'])
    })

    it('sends nothing when the client cannot ask the person', async () => {
      const { client, request } = await connect({ profileType: 'user', tools: [redeem] })
      const outcome = await call(client).catch((error: unknown) => error)
      expect(outcome instanceof Error || (outcome as { isError?: boolean }).isError).toBe(true)
      expect(request).not.toHaveBeenCalled()
    })
  })

  describe('confirming changes', () => {
    const MESSAGE = '223456789012345678'
    const deleteMessage = {
      name: 'discord_delete_message',
      arguments: { channel_id: CHANNEL, message_id: MESSAGE },
    }
    const sendMessage = {
      name: 'discord_send_message',
      arguments: { channel_id: CHANNEL, content: 'hi' },
    }
    const getChannel = { name: 'discord_get_channel', arguments: { channel_id: CHANNEL } }
    const agree = () => ({ action: 'accept' as const, content: { confirm: true } })

    describe('by asking the person', () => {
      it('asks before a destructive call, naming what it does, and sends once they agree', async () => {
        const answer = vi.fn(agree)
        const { client, request } = await connect({
          confirm: { mode: 'elicit', writes: false },
          answer,
        })
        const result = await client.callTool(deleteMessage)
        expect(answer).toHaveBeenCalledWith(
          `Delete a message? {"channel_id":"${CHANNEL}","message_id":"${MESSAGE}"}`,
        )
        expect(result.isError).toBeFalsy()
        expect(request).toHaveBeenCalledTimes(1)
      })

      it('sends nothing when the person declines', async () => {
        const { client, request } = await connect({
          confirm: { mode: 'elicit', writes: false },
          answer: () => ({ action: 'decline' }),
        })
        const result = await client.callTool(deleteMessage)
        expect(text(result)).toBe('discord_delete_message was not confirmed, so nothing was sent.')
        expect(request).not.toHaveBeenCalled()
      })

      it.each([
        ['does not ask before a write call by default', false, sendMessage, 0],
        ['asks before a write call when writes are included', true, sendMessage, 1],
        ['never asks before a read call', true, getChannel, 0],
      ])('%s', async (_, writes, call, asked) => {
        const answer = vi.fn(agree)
        const { client, request } = await connect({ confirm: { mode: 'elicit', writes }, answer })
        await client.callTool(call)
        expect(answer).toHaveBeenCalledTimes(asked)
        expect(request).toHaveBeenCalled()
      })

      it.each([
        ['GET', 0],
        ['DELETE', 1],
      ])('asks before discord_rest only when it changes something (%s)', async (method, asked) => {
        const answer = vi.fn(agree)
        const { client } = await connect({
          tools: [restTool],
          confirm: { mode: 'elicit', writes: false },
          answer,
        })
        await client.callTool({ name: 'discord_rest', arguments: { method, path: '/users/@me' } })
        expect(answer).toHaveBeenCalledTimes(asked)
      })
    })

    describe('by a confirm argument', () => {
      const inputOf = async (name: string, writes: boolean) => {
        const { client } = await connect({ tools: allTools, confirm: { mode: 'flag', writes } })
        const { tools } = await client.listTools()
        return tools.find((tool) => tool.name === name)?.inputSchema.properties ?? {}
      }

      it.each([
        ['discord_delete_message', false, true],
        ['discord_send_message', false, false],
        ['discord_send_message', true, true],
        ['discord_get_channel', true, false],
      ])('gives %s a confirm argument (writes: %s): %s', async (name, writes, expected) => {
        expect('confirm' in (await inputOf(name, writes))).toBe(expected)
      })

      it('refuses a call without confirm: true, telling the model to ask the person', async () => {
        const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
        const { client, request } = await connect({
          confirm: { mode: 'flag', writes: false },
          audit: { record },
        })
        const result = await client.callTool(deleteMessage)
        expect(result.isError).toBe(true)
        expect(text(result)).toBe(
          'discord_delete_message changes Discord, so this server needs confirm: true. Ask the person whether to go ahead, then call it again with confirm: true.',
        )
        expect(request).not.toHaveBeenCalled()
        expect(record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['error'])
      })

      it('sends a call with confirm: true, leaving confirm out of the recorded arguments', async () => {
        const record = vi.fn(async (_entry: Record<string, unknown>) => undefined)
        const { client, request } = await connect({
          confirm: { mode: 'flag', writes: false },
          audit: { record },
        })
        const result = await client.callTool({
          ...deleteMessage,
          arguments: { ...deleteMessage.arguments, confirm: true },
        })
        expect(result.isError).toBeFalsy()
        expect(request).toHaveBeenCalledTimes(1)
        expect(record.mock.calls[0][0].input).toEqual(deleteMessage.arguments)
      })
    })
  })

  describe('verifying MFA', () => {
    const GUILD = '323456789012345678'
    const renameGuild = defineTool({
      name: 'test_rename_guild',
      command: ['test', 'rename'],
      toolset: 'default',
      title: 'Rename a guild',
      description: 'Rename a guild.',
      profileTypes: ['user'],
      access: 'destructive',
      routes: ['PATCH /guilds/{guild_id}'],
      input: { guild_id: z.string(), name: z.string() },
      run: (rest, { guild_id, name }) =>
        rest.request('PATCH', `/guilds/${guild_id}`, { body: { name } }),
    })
    const call = { name: 'test_rename_guild', arguments: { guild_id: GUILD, name: 'new' } }
    const question = `Rename a guild? {"guild_id":"${GUILD}","name":"new"}`
    const mfaQuestion = `${question} Discord asks for multi-factor authentication first: enter the code from your authenticator app, or a backup code.`

    // Stands in for Discord: the guild route needs the JWT that /mfa/finish gives for code 123456.
    const actLikeDiscord = (request: ReturnType<typeof vi.fn>) =>
      request.mockImplementation(
        async (
          _method: string,
          path: string,
          options: { body?: unknown; headers?: Record<string, string> } = {},
        ) => {
          if (path === '/mfa/finish') {
            if ((options.body as { data: string }).data !== '123456') {
              throw new DiscordApiError(
                'POST /mfa/finish',
                400,
                60008,
                undefined,
                'Invalid two-factor code',
              )
            }
            return { token: 'jwt' }
          }
          if (options.headers?.['X-Discord-MFA-Authorization'] === 'jwt') return { id: GUILD }
          throw new MfaRequiredError(`PATCH /guilds/${GUILD}`, 401, 'ticket', [{ type: 'totp' }])
        },
      )
    const paths = (request: ReturnType<typeof vi.fn>) =>
      request.mock.calls.map(([method, path]) => `${method} ${path}`)

    it('asks the person for a code, verifies it and retries the call', async () => {
      const answer = vi.fn(() => ({ action: 'accept' as const, content: { code: ' 123456 ' } }))
      const { client, request } = await connect({
        profileType: 'user',
        tools: [renameGuild],
        answer,
      })
      actLikeDiscord(request)
      const result = await client.callTool(call)
      expect(result.isError).toBeFalsy()
      expect(answer.mock.calls).toEqual([[mfaQuestion]])
      expect(paths(request)).toEqual([
        `PATCH /guilds/${GUILD}`,
        `PATCH /guilds/${GUILD}`,
        'POST /mfa/finish',
        `PATCH /guilds/${GUILD}`,
      ])
      expect(request.mock.calls[2][2]).toEqual({
        body: { ticket: 'ticket', mfa_type: 'totp', data: '123456' },
      })
    })

    it('asks once for a call that is confirmed too, since the code question names the call', async () => {
      const answers: { action: 'accept'; content: Record<string, string | boolean> }[] = [
        { action: 'accept', content: { confirm: true } },
        { action: 'accept', content: { code: '123456' } },
      ]
      const answer = vi.fn(() => answers.shift() ?? { action: 'decline' as const })
      const { client, request } = await connect({
        profileType: 'user',
        tools: [renameGuild],
        confirm: { mode: 'elicit', writes: false },
        answer,
      })
      actLikeDiscord(request)
      const result = await client.callTool(call)
      expect(result.isError).toBeFalsy()
      expect(answer.mock.calls).toEqual([[question], [mfaQuestion]])
    })

    it('does not ask again while the JWT lasts', async () => {
      const answer = vi.fn(() => ({ action: 'accept' as const, content: { code: '123456' } }))
      const { client, request } = await connect({
        profileType: 'user',
        tools: [renameGuild],
        answer,
      })
      actLikeDiscord(request)
      await client.callTool(call)
      const second = await client.callTool(call)
      expect(second.isError).toBeFalsy()
      expect(answer).toHaveBeenCalledTimes(1)
    })

    it('sends no code when the person declines', async () => {
      const { client, request } = await connect({
        profileType: 'user',
        tools: [renameGuild],
        answer: () => ({ action: 'decline' }),
      })
      actLikeDiscord(request)
      const result = await client.callTool(call)
      expect(text(result)).toBe(
        'test_rename_guild needs multi-factor authentication, which was not given.',
      )
      expect(paths(request)).not.toContain('POST /mfa/finish')
    })

    it("reports Discord's refusal of a wrong code without asking again", async () => {
      const answer = vi.fn(() => ({ action: 'accept' as const, content: { code: '000000' } }))
      const { client, request } = await connect({
        profileType: 'user',
        tools: [renameGuild],
        answer,
      })
      actLikeDiscord(request)
      const result = await client.callTool(call)
      expect(text(result)).toBe(
        'POST /mfa/finish failed with 400 (code 60008): Invalid two-factor code',
      )
      expect(answer).toHaveBeenCalledTimes(1)
    })

    it('reports the requirement when the client cannot ask the person', async () => {
      const { client, request } = await connect({ profileType: 'user', tools: [renameGuild] })
      actLikeDiscord(request)
      const outcome = await client.callTool(call).catch((error: unknown) => error)
      expect(outcome instanceof Error || (outcome as { isError?: boolean }).isError).toBe(true)
      expect(paths(request)).not.toContain('POST /mfa/finish')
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
