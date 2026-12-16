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
    ([, , options]) =>
      options as {
        body?: Record<string, unknown>
        query?: unknown
        files?: { name: string }[]
      },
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

  it('changes the description and spoiler mark of a kept attachment', async () => {
    const [options] = await sentOptions('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      keep_attachments: [
        { id: STICKER, description: 'The chart', is_spoiler: true },
        '423456789012345678',
      ],
    })
    expect(options?.body).toEqual({
      attachments: [
        { id: STICKER, description: 'The chart', is_spoiler: true },
        { id: '423456789012345678' },
      ],
    })
  })

  it('adds new files to an edited message, listing the kept and the new attachments', async () => {
    const [options] = await sentOptions('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      keep_attachments: [{ id: STICKER, is_spoiler: false }],
      files: [{ filename: 'chart.png', text: 'PNG', is_spoiler: true }],
    })
    expect(options?.body).toEqual({
      attachments: [
        { id: STICKER, is_spoiler: false },
        { id: 0, filename: 'chart.png', is_spoiler: true },
      ],
    })
    expect(options?.files?.map(({ name }) => name)).toEqual(['chart.png'])
  })

  it.each([
    ['discord_edit_webhook_message', { message_id: MESSAGE }],
    ['discord_edit_interaction_response', { application_id: CHANNEL, interaction_token: 'token' }],
  ])('adds new files with %s', async (name, input) => {
    const [options] = await sentOptions(name, {
      ...input,
      keep_attachments: [],
      files: [{ filename: 'review.md', text: '# Review' }],
    })
    expect(options?.body).toMatchObject({
      attachments: [{ id: 0, filename: 'review.md' }],
    })
    expect(options?.files?.map(({ name }) => name)).toEqual(['review.md'])
  })

  // Discord takes the attachments of an edit as all of them afterwards, so
  // files without keep_attachments would remove the ones already there.
  it('refuses to add files without listing the attachments to keep', async () => {
    await expect(
      sentOptions('discord_edit_message', {
        channel_id: CHANNEL,
        message_id: MESSAGE,
        files: [{ filename: 'chart.png', text: 'PNG' }],
      }),
    ).rejects.toThrow('files needs keep_attachments')
  })

  it('refuses more than 10 attachments on an edited message', async () => {
    await expect(
      sentOptions('discord_edit_message', {
        channel_id: CHANNEL,
        message_id: MESSAGE,
        keep_attachments: Array.from({ length: 10 }, () => STICKER),
        files: [{ filename: 'chart.png', text: 'PNG' }],
      }),
    ).rejects.toThrow('at most 10 attachments')
  })

  it('leaves the attachments of an edited message alone when none are listed', async () => {
    const [options] = await sentOptions('discord_edit_message', {
      channel_id: CHANNEL,
      message_id: MESSAGE,
      content: 'edited',
    })
    expect(options?.body?.attachments).toBeUndefined()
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
