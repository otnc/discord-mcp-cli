import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { limitMentions } from '../rest/limit-mentions'
import type { RequestOptions, RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const CHANNEL = '123456789012345678'
const LOBBY = '223456789012345678'
const USER = '323456789012345678'

/** Parses the input as the MCP server would, runs the tool, and returns what it sent. */
const sent = async (
  name: string,
  input: Record<string, unknown>,
  wrap = (rest: RestClient) => rest,
) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (_method: string, _path: string, _options?: RequestOptions) => ({
    id: '1',
    channel_id: CHANNEL,
  }))
  await tool.run(
    wrap({ request } as unknown as RestClient),
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls.map(([, , options]) => ({
    body: (options?.body ?? {}) as Record<string, unknown>,
    files: options?.files,
  }))
}

describe('allowed mentions per call', () => {
  it('sends them with every part of a split message', async () => {
    const parts = await sent('discord_send_message', {
      channel_id: CHANNEL,
      content: `${'a'.repeat(1999)}\n${'b'.repeat(10)}`,
      reply_to: USER,
      allowed_mentions: { parse: [], replied_user: false },
    })
    expect(parts).toHaveLength(2)
    for (const part of parts) {
      expect(part.body.allowed_mentions).toEqual({
        parse: [],
        replied_user: false,
      })
    }
  })

  it('cannot widen what the server allows to ping', async () => {
    const [options] = await sent(
      'discord_send_message',
      {
        channel_id: CHANNEL,
        content: '@everyone hi',
        allowed_mentions: { parse: ['everyone', 'users'] },
      },
      (rest) => limitMentions(rest, new Set(['users'])),
    )
    expect(options.body.allowed_mentions).toEqual({
      parse: ['users'],
    })
  })

  it.each([
    ['discord_edit_message', { channel_id: CHANNEL, message_id: USER, content: 'x' }],
    ['discord_send_lobby_message', { lobby_id: LOBBY, content: 'x' }],
  ])('takes them in %s', async (name, input) => {
    const [options] = await sent(name, { ...input, allowed_mentions: { users: [USER] } })
    expect(options.body.allowed_mentions).toEqual({ users: [USER] })
  })
})

describe('lobby message files', () => {
  it('uploads files and lists them as attachments', async () => {
    const [options] = await sent('discord_send_lobby_message', {
      lobby_id: LOBBY,
      files: [{ filename: 'notes.md', text: '# Notes' }],
      shared_client_theme: { colors: ['ff0000'], gradient_angle: 90, base_mix: 50 },
    })
    expect(options.body).toMatchObject({
      attachments: [{ id: 0, filename: 'notes.md' }],
      shared_client_theme: { colors: ['ff0000'], gradient_angle: 90, base_mix: 50 },
    })
    expect(options.files).toEqual([{ name: 'notes.md', data: expect.any(Blob) }])
  })
})
