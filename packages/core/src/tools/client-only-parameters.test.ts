import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const MESSAGE = '323456789012345678'
const ROLE = '423456789012345678'
const COMMAND = '523456789012345678'
const SKU = '623456789012345678'

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns its first request. */
const sent = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(
    async (..._args: unknown[]): Promise<unknown> => ({
      messages: [],
      total_results: 0,
      threads: [],
    }),
  )
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  const [method, path, options] = request.mock.calls[0] as [
    string,
    string,
    { body?: unknown; query?: Record<string, unknown> } | undefined,
  ]
  return { method, path, body: options?.body, query: options?.query }
}

describe('client-only parameters', () => {
  it('adds a burst reaction, and a normal one when asked', async () => {
    const input = { channel_id: CHANNEL, message_id: MESSAGE, emoji: '👍' }
    expect((await sent('discord_add_reaction', { ...input, type: 'burst' })).query).toEqual({
      type: 1,
    })
    expect((await sent('discord_add_reaction', { ...input, type: 'normal' })).query).toEqual({
      type: 0,
    })
  })

  it.each([
    ['discord_create_role', { guild_id: GUILD, name: 'mods' }],
    ['discord_edit_role', { guild_id: GUILD, role_id: ROLE }],
  ])('%s sends a role description, and clears it with null', async (name, input) => {
    expect((await sent(name, { ...input, description: 'Keeps order' })).body).toMatchObject({
      description: 'Keeps order',
    })
    expect((await sent(name, { ...input, description: null })).body).toMatchObject({
      description: null,
    })
  })

  it('creates an invite with the flags a caller may set', async () => {
    expect(
      (
        await sent('discord_create_invite', {
          channel_id: CHANNEL,
          flags: ['IS_GUEST_INVITE', 'IS_APPLICATION_BYPASS'],
        })
      ).body,
    ).toEqual({ flags: 9 })
  })

  it.each([
    ['discord_search_messages', { guild_id: GUILD }],
    ['discord_search_dm_messages', { channel_id: CHANNEL }],
  ])('%s filters by application command', async (name, input) => {
    expect(
      (await sent(name, { ...input, command_id: COMMAND, command_name: 'roll' })).query,
    ).toMatchObject({ command_id: COMMAND, command_name: 'roll' })
    await expect(sent(name, { ...input, command_id: COMMAND })).rejects.toThrow(
      'command_id and command_name must be given together',
    )
    await expect(sent(name, { ...input, command_name: 'roll' })).rejects.toThrow(
      'command_id and command_name must be given together',
    )
  })

  it('looks up an invite with its permission fields', async () => {
    expect(
      (await sent('discord_get_invite', { code: 'abc123', with_permissions: true })).query,
    ).toMatchObject({ with_counts: true, with_permissions: true })
  })

  it('lists integrations with commands and role connection metadata', async () => {
    expect(
      (
        await sent('discord_list_integrations', {
          guild_id: GUILD,
          has_commands: true,
          include_role_connections_metadata: true,
        })
      ).query,
    ).toEqual({ has_commands: true, include_role_connections_metadata: true })
  })

  it('creates a gift code in a style and looks one up with its application', async () => {
    expect(
      (await sent('discord_create_gift_code', { sku_id: SKU, gift_style: 'cake' })).body,
    ).toEqual({ sku_id: SKU, gift_style: 5 })
    expect(
      (await sent('discord_get_gift_code', { gift_code: 'abcd1234', with_application: true }))
        .query,
    ).toEqual({ with_subscription_plan: true, with_application: true })
  })
})
