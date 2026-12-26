import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from '../rest/rest-client'
import { defaultTools } from './default-tools'
import { withoutGatewayStore } from './without-gateway-store'

const runToolCalls = async (
  name: string,
  input: Record<string, unknown>,
  response: unknown = [],
) => {
  const tool = defaultTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (): Promise<unknown> => response)
  await tool.run(
    { request } as unknown as RestClient,
    input as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls as unknown[][]
}

const runTool = async (name: string, input: Record<string, unknown>, response?: unknown) =>
  (await runToolCalls(name, input, response))[0]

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

  it('uploads files with the last part of a split message, so its embeds can show them', async () => {
    const calls = await runToolCalls('discord_send_message', {
      channel_id: CHANNEL,
      content: `${'a'.repeat(2000)} b`,
      embeds: [{ image: { url: 'attachment://chart.png' } }],
      files: [{ filename: 'chart.png', data: 'data:image/png;base64,iVBORw0KGgo=' }],
    })
    const options = calls.map(([, , options]) => options as { body: unknown; files?: unknown[] })
    expect(options.map(({ files }) => files?.length)).toEqual([undefined, 1])
    expect(options.map(({ body }) => body)).toEqual([
      { content: 'a'.repeat(2000) },
      {
        content: 'b',
        embeds: [{ image: { url: 'attachment://chart.png' } }],
        attachments: [{ id: 0, filename: 'chart.png' }],
      },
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

  it('uploads files through the webhook with the last part of a split message', async () => {
    const calls = await runToolCalls('discord_execute_webhook', {
      content: `${'a'.repeat(2000)} b`,
      files: [{ filename: 'review.md', text: '# Review' }],
    })
    const options = calls.map(([, , options]) => options as { body: unknown; files?: unknown[] })
    expect(options.map(({ files }) => files?.length)).toEqual([undefined, 1])
    expect(options[1]?.body).toEqual({
      content: 'b',
      attachments: [{ id: 0, filename: 'review.md' }],
    })
  })

  it('starts a forum post through the webhook and sends the rest of a split message into it', async () => {
    const calls = await runToolCalls(
      'discord_execute_webhook',
      { content: `${'a'.repeat(2000)} b`, thread_name: 'release', applied_tags: [MESSAGE] },
      { id: MESSAGE, channel_id: CHANNEL },
    )
    expect(calls.map(([, , options]) => options)).toEqual([
      {
        query: { wait: true },
        body: { content: 'a'.repeat(2000), thread_name: 'release', applied_tags: [MESSAGE] },
      },
      { query: { wait: true, thread_id: CHANNEL }, body: { content: 'b' } },
    ])
  })

  it.each([
    [
      'thread_name with thread_id',
      { thread_name: 'release', thread_id: CHANNEL },
      'Give thread_name or thread_id',
    ],
    ['applied_tags without thread_name', { applied_tags: [MESSAGE] }, 'applied_tags needs'],
  ])('refuses %s before sending through the webhook', async (_, input, message) => {
    await expect(
      runToolCalls('discord_execute_webhook', { content: 'deployed', ...input }),
    ).rejects.toThrow(message)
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

  it('starts a thread from a message', async () => {
    expect(
      await runTool('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'topic',
        message_id: MESSAGE,
      }),
    ).toEqual([
      'POST',
      `/channels/${CHANNEL}/messages/${MESSAGE}/threads`,
      { body: { name: 'topic' } },
    ])
  })

  it('starts a public thread without a message unless private is asked for', async () => {
    const [, path, publicOptions] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'a',
    })
    expect(path).toBe(`/channels/${CHANNEL}/threads`)
    expect(publicOptions).toEqual({ body: { name: 'a', type: 11 } })
    const [, , privateOptions] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'a',
      private: true,
    })
    expect(privateOptions).toEqual({ body: { name: 'a', type: 12 } })
  })

  it('starts a forum post with its first message and no thread type', async () => {
    const [, , options] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'post',
      content: 'hello',
      auto_archive_duration: 1440,
    })
    expect(options).toEqual({
      body: { name: 'post', auto_archive_duration: 1440, message: { content: 'hello' } },
    })
  })

  it('tags a forum post', async () => {
    const [, , options] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'post',
      content: 'hello',
      applied_tags: [MESSAGE],
    })
    expect(options).toEqual({
      body: { name: 'post', message: { content: 'hello' }, applied_tags: [MESSAGE] },
    })
  })

  it('starts a forum post whose first message is embeds, components and flags', async () => {
    const [, , options] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'post',
      embeds: [{ title: 'release' }],
      components: [
        { type: 1, components: [{ type: 2, style: 1, label: 'open', custom_id: 'open' }] },
      ],
      flags: ['SUPPRESS_NOTIFICATIONS'],
      allowed_mentions: {},
    })
    expect(options).toEqual({
      body: {
        name: 'post',
        message: {
          embeds: [{ title: 'release' }],
          allowed_mentions: {},
          components: [
            { type: 1, components: [{ type: 2, style: 1, label: 'open', custom_id: 'open' }] },
          ],
          flags: 4096,
        },
      },
    })
  })

  it('uploads files with the first message of a forum post', async () => {
    const [, , options] = await runTool('discord_create_thread', {
      channel_id: CHANNEL,
      name: 'post',
      files: [{ filename: 'notes.md', text: '# notes' }],
      applied_tags: [MESSAGE],
    })
    const sent = options as { body: unknown; files?: { name: string }[] }
    expect(sent.body).toEqual({
      name: 'post',
      message: { attachments: [{ id: 0, filename: 'notes.md' }] },
      applied_tags: [MESSAGE],
    })
    expect(sent.files).toHaveLength(1)
    expect(sent.files?.[0]?.name).toBe('notes.md')
  })

  it('refuses a first message combined with message_id, and flags without one', async () => {
    await expect(
      runToolCalls('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'a',
        message_id: MESSAGE,
        embeds: [{ title: 'x' }],
      }),
    ).rejects.toThrow('message_id')
    await expect(
      runToolCalls('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'a',
        flags: ['SUPPRESS_EMBEDS'],
      }),
    ).rejects.toThrow('first message')
  })

  it('refuses tags for a thread that is not a forum post, before sending it', async () => {
    await expect(
      runToolCalls('discord_create_thread', {
        channel_id: CHANNEL,
        name: 'a',
        applied_tags: [MESSAGE],
      }),
    ).rejects.toThrow('applied_tags')
  })

  it('lists private archived threads from their own route', async () => {
    const [, path] = await runTool('discord_list_archived_threads', {
      channel_id: CHANNEL,
      private: true,
    })
    expect(path).toBe(`/channels/${CHANNEL}/threads/archived/private`)
  })

  it('uses the current pin routes', async () => {
    expect(await runTool('discord_get_pins', { channel_id: CHANNEL, limit: 10 })).toEqual([
      'GET',
      `/channels/${CHANNEL}/messages/pins`,
      { query: { limit: 10 } },
    ])
    const [method, path] = await runTool('discord_unpin_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
    })
    expect([method, path]).toEqual(['DELETE', `/channels/${CHANNEL}/messages/pins/${MESSAGE}`])
  })

  it('opens a DM with the recipient in the body', async () => {
    expect(await runTool('discord_open_dm', { user_id: MESSAGE })).toEqual([
      'POST',
      '/users/@me/channels',
      { body: { recipient_id: MESSAGE } },
    ])
  })

  it('removes only the own reaction, with the emoji encoded', async () => {
    const [method, path] = await runTool('discord_remove_reaction', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      emoji: 'blob:123456789012345678',
    })
    expect(method).toBe('DELETE')
    expect(path).toBe(
      `/channels/${CHANNEL}/messages/${MESSAGE}/reactions/blob%3A123456789012345678/@me`,
    )
  })

  it('addresses a webhook message relative to the webhook, in its thread', async () => {
    expect(
      await runTool('discord_delete_webhook_message', { message_id: MESSAGE, thread_id: CHANNEL }),
    ).toEqual(['DELETE', `/messages/${MESSAGE}`, { query: { thread_id: CHANNEL } }])
  })

  it('maps the search filters to Discord query names', async () => {
    const [method, path, options] = await runTool(
      'discord_search_messages',
      {
        guild_id: CHANNEL,
        content: 'release',
        author_ids: [MESSAGE],
        channel_ids: [CHANNEL],
        has: ['link'],
        before: MESSAGE,
      },
      { total_results: 0, messages: [] },
    )
    expect([method, path]).toEqual(['GET', `/guilds/${CHANNEL}/messages/search`])
    expect(options).toEqual({
      query: {
        content: 'release',
        has: ['link'],
        author_id: [MESSAGE],
        channel_id: [CHANNEL],
        max_id: MESSAGE,
      },
    })
  })
})
