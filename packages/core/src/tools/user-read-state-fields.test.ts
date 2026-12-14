import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const MESSAGE = '323456789012345678'

/** Parses the input as the MCP server would and runs the tool against `respond`. */
const runTool = async (
  name: string,
  input: Record<string, unknown>,
  respond: (method: string, path: string) => unknown = () => undefined,
) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (method: string, path: string, _options?: unknown) =>
    respond(method, path),
  )
  const result = await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return { calls: request.mock.calls, result }
}

describe('user read state, mention and poll fields', () => {
  it('marks many read, naming feature read states by their number', async () => {
    const { calls } = await runTool('discord_mark_many_read', {
      read_states: [
        { channel_id: CHANNEL, message_id: MESSAGE },
        { channel_id: GUILD, message_id: MESSAGE, type: 'guild_event' },
        { channel_id: GUILD, message_id: MESSAGE, type: 'message_requests' },
      ],
    })
    expect(calls).toEqual([
      [
        'POST',
        '/read-states/ack-bulk',
        {
          body: {
            read_states: [
              { channel_id: CHANNEL, message_id: MESSAGE },
              { channel_id: GUILD, message_id: MESSAGE, read_state_type: 1 },
              { channel_id: GUILD, message_id: MESSAGE, read_state_type: 5 },
            ],
          },
        },
      ],
    ])
  })

  it('marks every guild channel with messages read, 100 per request', async () => {
    const channels = Array.from({ length: 150 }, (_, index) => ({
      id: String(100000000000000000n + BigInt(index)),
      last_message_id: index === 0 ? null : MESSAGE,
    }))
    const { calls, result } = await runTool('discord_mark_guild_read', { guild_id: GUILD }, () =>
      channels.concat({ id: CHANNEL } as never),
    )
    const sent = calls.slice(1).map(([, , options]) => {
      const { read_states } = (options as { body: { read_states: unknown[] } }).body
      return read_states
    })
    expect(calls[0].slice(0, 2)).toEqual(['GET', `/guilds/${GUILD}/channels`])
    expect(
      calls
        .slice(1)
        .every(([method, path]) => `${method} ${path}` === 'POST /read-states/ack-bulk'),
    ).toBe(true)
    expect(sent.map((readStates) => readStates.length)).toEqual([100, 49])
    expect(sent[0][0]).toEqual({ channel_id: channels[1].id, message_id: MESSAGE })
    expect(result).toEqual({ channels_marked_read: 149 })
  })

  it('sends nothing more for a guild without messages', async () => {
    const { calls, result } = await runTool(
      'discord_mark_guild_read',
      { guild_id: GUILD },
      () => [],
    )
    expect(calls).toHaveLength(1)
    expect(result).toEqual({ channels_marked_read: 0 })
  })

  it('lists recent mentions with their filters', async () => {
    const { calls } = await runTool('discord_list_recent_mentions', {
      limit: 50,
      guild_id: GUILD,
      everyone: false,
    })
    expect(calls).toEqual([
      ['GET', '/users/@me/mentions', { query: { limit: 50, guild_id: GUILD, everyone: false } }],
    ])
  })

  it('votes in a poll, and takes the vote back with no answers', async () => {
    const vote = await runTool('discord_vote_poll', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      answer_ids: [2],
    })
    expect(vote.calls).toEqual([
      ['PUT', `/channels/${CHANNEL}/polls/${MESSAGE}/answers/@me`, { body: { answer_ids: [2] } }],
    ])
    const clear = await runTool('discord_vote_poll', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      answer_ids: [],
    })
    expect(clear.calls[0][2]).toEqual({ body: { answer_ids: [] } })
  })
})
