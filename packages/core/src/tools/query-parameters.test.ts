import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const USER = '323456789012345678'
const MESSAGE = '423456789012345678'

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns the query of its first request. */
const sentQuery = async (name: string, input: Record<string, unknown>) => {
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
  return (request.mock.calls[0]?.[2] as { query?: Record<string, unknown> } | undefined)?.query
}

describe('query parameters', () => {
  it.each([
    ['discord_list_bans', { guild_id: GUILD, before: USER }, { before: USER }],
    ['discord_list_guilds', { before: GUILD, shard: 0 }, { before: GUILD, shard: 0 }],
    [
      'discord_get_reactions',
      { channel_id: CHANNEL, message_id: MESSAGE, emoji: '👍', type: 'burst' },
      { type: 1 },
    ],
    ['discord_get_audit_log', { guild_id: GUILD, target_id: USER }, { target_id: USER }],
    [
      'discord_get_invite',
      { code: 'abc', guild_scheduled_event_id: GUILD },
      { guild_scheduled_event_id: GUILD },
    ],
    [
      'discord_list_entitlements',
      { application_id: GUILD, only_active: true },
      { only_active: true },
    ],
    [
      'discord_search_threads',
      { channel_id: CHANNEL, name: 'bug report', slop: 2, after: USER, before: MESSAGE },
      { slop: 2, min_id: USER, max_id: MESSAGE },
    ],
    ['discord_execute_github_webhook', { event: 'push', payload: {}, wait: true }, { wait: true }],
  ])('%s sends the query it was missing', async (name, input, expected) => {
    expect(await sentQuery(name, input)).toMatchObject(expected)
  })

  it('rejects a negative or fractional guild shard', () => {
    const input = z.object(toolNamed('discord_list_guilds').input)
    expect(input.safeParse({ shard: -1 }).success).toBe(false)
    expect(input.safeParse({ shard: 0.5 }).success).toBe(false)
  })

  it('lists every gift code when no SKU is given', async () => {
    expect(await sentQuery('discord_list_gift_codes', {})).toEqual({})
  })

  it('searches messages by author type, replies, mentions, links and attachments', async () => {
    expect(
      await sentQuery('discord_search_messages', {
        guild_id: GUILD,
        author_type: ['bot', '-webhook'],
        mentions_role_ids: [USER],
        replied_to_user_ids: [USER],
        replied_to_message_ids: [MESSAGE],
        mention_everyone: true,
        link_hostnames: ['github.com'],
        embed_providers: ['YouTube'],
        embed_types: ['video'],
        attachment_extensions: ['pdf'],
        attachment_filenames: ['report'],
        content: 'release notes',
        slop: 3,
      }),
    ).toMatchObject({
      author_type: ['bot', '-webhook'],
      mentions_role_id: [USER],
      replied_to_user_id: [USER],
      replied_to_message_id: [MESSAGE],
      mention_everyone: true,
      link_hostname: ['github.com'],
      embed_provider: ['YouTube'],
      embed_type: ['video'],
      attachment_extension: ['pdf'],
      attachment_filename: ['report'],
      slop: 3,
    })
  })
})
