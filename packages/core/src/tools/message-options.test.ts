import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const CHANNEL = '123456789012345678'
const MESSAGE = '223456789012345678'
const STICKER = '323456789012345678'
const BUTTONS = [
  { type: 1, components: [{ type: 2, style: 5, label: 'Docs', url: 'https://x.y' }] },
]
const POLL = { question: { text: 'Lunch?' }, answers: [{ poll_media: { text: 'Pizza' } }] }

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns the options of each request. */
const sentOptions = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ channel_id: CHANNEL }))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls.map(
    ([, , options]) => options as { body?: Record<string, unknown>; query?: unknown },
  )
}

const parses = (name: string, input: Record<string, unknown>) =>
  z.object(toolNamed(name).input).safeParse(input).success

describe('message options', () => {
  it('sends flags, tts and the rest on the parts of a split message where they belong', async () => {
    const options = await sentOptions('discord_send_message', {
      channel_id: CHANNEL,
      content: `${'a'.repeat(2000)} b`,
      flags: ['SUPPRESS_EMBEDS', 'SUPPRESS_NOTIFICATIONS'],
      tts: true,
      components: BUTTONS,
      sticker_ids: [STICKER],
      poll: POLL,
    })
    expect(options.map(({ body }) => body)).toEqual([
      { content: 'a'.repeat(2000), flags: 4 | 4096, tts: true },
      {
        content: 'b',
        flags: 4 | 4096,
        tts: true,
        components: BUTTONS,
        sticker_ids: [STICKER],
        poll: POLL,
      },
    ])
  })

  it('sends a nonce that Discord enforces with a message that fits in one part', async () => {
    const [options] = await sentOptions('discord_send_message', {
      channel_id: CHANNEL,
      content: 'hi',
      nonce: 'retry-1',
      enforce_nonce: true,
    })
    expect(options?.body).toEqual({ content: 'hi', nonce: 'retry-1', enforce_nonce: true })
  })

  // Every part would carry the same nonce, so Discord would answer the later parts with the first.
  it('refuses a nonce with content that needs several messages', async () => {
    await expect(
      sentOptions('discord_send_message', {
        channel_id: CHANNEL,
        content: `${'a'.repeat(2000)} b`,
        nonce: 'retry-1',
      }),
    ).rejects.toThrow('nonce needs content that fits in one message')
  })

  it.each([
    [
      'discord_edit_message',
      { channel_id: CHANNEL, message_id: MESSAGE },
      'SUPPRESS_NOTIFICATIONS',
    ],
    ['discord_send_message', { channel_id: CHANNEL }, 'EPHEMERAL'],
  ])('refuses a flag that %s cannot set', (name, input, flag) => {
    expect(parses(name, { ...input, flags: [flag] })).toBe(false)
  })

  it('keeps only the listed attachments of an edited message', async () => {
    const [options] = await sentOptions('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      keep_attachments: [STICKER],
      flags: ['SUPPRESS_EMBEDS'],
    })
    expect(options?.body).toEqual({ attachments: [{ id: STICKER }], flags: 4 })
  })

  it('leaves the attachments of an edited message alone when none are listed', async () => {
    const [options] = await sentOptions('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      content: 'edited',
    })
    expect(options?.body?.attachments).toBeUndefined()
  })

  const KEPT = '423456789012345678'
  const OTHER = '523456789012345678'

  /** Runs an edit tool against a message that carries KEPT and OTHER, and returns each request. */
  const editRequests = async (name: string, input: Record<string, unknown>) => {
    const tool = toolNamed(name)
    const request = vi.fn(
      async (..._args: unknown[]): Promise<unknown> => ({
        attachments: [{ id: KEPT }, { id: OTHER }],
      }),
    )
    await tool.run(
      { request } as unknown as RestClient,
      z.object(tool.input).parse(input) as never,
      withoutGatewayStore('unused'),
    )
    return request.mock.calls.map(([method, , options]) => ({
      method,
      ...(options as { body?: Record<string, unknown>; files?: { name: string }[] }),
    }))
  }

  it('lists the kept attachments with their changes before the new files of an edit', async () => {
    const requests = await editRequests('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      keep_attachments: [KEPT],
      update_attachments: [{ id: KEPT, description: 'Alt', is_spoiler: true }],
      files: [{ filename: 'new.md', text: 'new', is_spoiler: true }],
    })
    expect(requests.map(({ method }) => method)).toEqual(['PATCH'])
    expect(requests[0]?.body?.attachments).toEqual([
      { id: KEPT, description: 'Alt', is_spoiler: true },
      { id: 0, filename: 'new.md', description: undefined, is_spoiler: true },
    ])
    expect(requests[0]?.files?.map(({ name }) => name)).toEqual(['new.md'])
  })

  // Discord removes every attachment the edit does not list, so adding files alone would drop the old ones.
  it.each([
    ['discord_edit_message', { channel_id: CHANNEL, message_id: MESSAGE }],
    ['discord_edit_webhook_message', { message_id: MESSAGE }],
    ['discord_edit_interaction_response', { application_id: CHANNEL, interaction_token: 'token' }],
  ])('keeps every attachment already on the message when %s adds files', async (name, input) => {
    const requests = await editRequests(name, {
      ...input,
      files: [{ filename: 'new.md', text: 'new' }],
    })
    expect(requests.map(({ method }) => method)).toEqual(['GET', 'PATCH'])
    expect(requests[1]?.body?.attachments).toEqual([
      { id: KEPT },
      { id: OTHER },
      { id: 0, filename: 'new.md', description: undefined, is_spoiler: undefined },
    ])
  })

  it('keeps every attachment when an edit only changes one of them', async () => {
    const requests = await editRequests('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      update_attachments: [{ id: OTHER, is_spoiler: false }],
    })
    expect(requests[1]?.body?.attachments).toEqual([{ id: KEPT }, { id: OTHER, is_spoiler: false }])
  })

  it('refuses to change an attachment that the edit removes', async () => {
    await expect(
      editRequests('discord_edit_message', {
        channel_id: CHANNEL,
        message_id: MESSAGE,
        keep_attachments: [KEPT],
        update_attachments: [{ id: OTHER, description: 'Alt' }],
      }),
    ).rejects.toThrow(OTHER)
  })

  // Without with_components, Discord drops the components a webhook sends.
  it.each([
    ['discord_execute_webhook', {}],
    ['discord_edit_webhook_message', { message_id: MESSAGE }],
    ['discord_edit_interaction_response', { application_id: CHANNEL, interaction_token: 'token' }],
  ])('asks %s to use the components it sends', async (name, input) => {
    const [withComponents] = await sentOptions(name, { ...input, components: BUTTONS })
    const [without] = await sentOptions(name, { ...input, content: 'hi' })
    expect(withComponents?.query).toMatchObject({ with_components: true })
    expect(without?.query ?? {}).not.toMatchObject({ with_components: true })
  })

  it.each([
    'discord_get_interaction_response',
    'discord_edit_interaction_response',
    'discord_delete_interaction_response',
  ])('reaches a response in a thread with %s', async (name) => {
    const [options] = await sentOptions(name, {
      application_id: CHANNEL,
      interaction_token: 'token',
      thread_id: MESSAGE,
    })
    expect(options?.query).toMatchObject({ thread_id: MESSAGE })
  })

  it('replies in a lobby with the other message fields', async () => {
    const [options] = await sentOptions('discord_send_lobby_message', {
      lobby_id: CHANNEL,
      content: 'gg',
      reply_to: MESSAGE,
      flags: ['SUPPRESS_NOTIFICATIONS'],
      poll: POLL,
    })
    expect(options?.body).toEqual({
      content: 'gg',
      message_reference: { message_id: MESSAGE, fail_if_not_exists: false },
      flags: 4096,
      poll: POLL,
    })
  })
})
