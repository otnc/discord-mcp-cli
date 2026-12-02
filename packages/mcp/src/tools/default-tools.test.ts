import type { RestClient } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it, vi } from 'vitest'
import { defaultTools } from './default-tools'

const runToolCalls = async (name: string, input: Record<string, unknown>) => {
  const tool = defaultTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (): Promise<unknown> => [])
  await tool.run({ request } as unknown as RestClient, input as never)
  return request.mock.calls as unknown[][]
}

const runTool = async (name: string, input: Record<string, unknown>) =>
  (await runToolCalls(name, input))[0]

const CHANNEL = '123456789012345678'
const MESSAGE = '223456789012345678'

describe('defaultTools', () => {
  it('has unique names with the discord_ prefix', () => {
    const names = defaultTools.map((tool) => tool.name)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) expect(name).toMatch(/^discord_[a-z_]+$/)
  })

  it('sends a reply as a message reference that tolerates a deleted target', async () => {
    expect(
      await runTool('discord_send_message', {
        channel_id: CHANNEL,
        content: 'hi',
        reply_to: MESSAGE,
      }),
    ).toEqual([
      'POST',
      `/channels/${CHANNEL}/messages`,
      {
        body: {
          content: 'hi',
          embeds: undefined,
          message_reference: { message_id: MESSAGE, fail_if_not_exists: false },
        },
      },
    ])
  })

  it('splits long content into messages, replying with the first and embedding with the last', async () => {
    const calls = await runToolCalls('discord_send_message', {
      channel_id: CHANNEL,
      content: `${'a'.repeat(2000)}
${'b'.repeat(10)}`,
      embeds: [{ title: 'end' }],
      reply_to: MESSAGE,
    })
    expect(calls.map(([, , options]) => (options as { body: unknown }).body)).toEqual([
      {
        content: 'a'.repeat(2000),
        message_reference: { message_id: MESSAGE, fail_if_not_exists: false },
      },
      { content: 'b'.repeat(10), embeds: [{ title: 'end' }] },
    ])
  })

  it('URL-encodes the reaction emoji', async () => {
    const [, path] = await runTool('discord_add_reaction', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      emoji: '👍',
    })
    expect(path).toBe(`/channels/${CHANNEL}/messages/${MESSAGE}/reactions/%F0%9F%91%8D/@me`)
  })

  it('passes the paging options of get_messages as query parameters', async () => {
    expect(
      await runTool('discord_get_messages', { channel_id: CHANNEL, limit: 10, before: MESSAGE }),
    ).toEqual(['GET', `/channels/${CHANNEL}/messages`, { query: { limit: 10, before: MESSAGE } }])
  })

  it('waits for the webhook message and targets the thread through the query', async () => {
    expect(
      await runTool('discord_execute_webhook', { content: 'deployed', thread_id: CHANNEL }),
    ).toEqual([
      'POST',
      '',
      { query: { wait: true, thread_id: CHANNEL }, body: { content: 'deployed' } },
    ])
  })

  it('keeps the webhook name on every part of a split message', async () => {
    const calls = await runToolCalls('discord_execute_webhook', {
      content: `${'a'.repeat(2000)} b`,
      username: 'deploy bot',
    })
    expect(calls.map(([, , options]) => (options as { body: unknown }).body)).toEqual([
      { content: 'a'.repeat(2000), username: 'deploy bot' },
      { content: 'b', username: 'deploy bot' },
    ])
  })

  it('records the audit log reason of a deletion', async () => {
    const [method, , options] = await runTool('discord_delete_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      reason: 'spam',
    })
    expect(method).toBe('DELETE')
    expect(options).toEqual({ reason: 'spam' })
  })
})
