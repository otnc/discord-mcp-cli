import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { allTools } from './all-tools'

const CHANNEL = '123456789012345678'
const GUILD = '223456789012345678'

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

const parse = (name: string, input: Record<string, unknown>) =>
  z.object(toolNamed(name).input).safeParse(input)

const issuePaths = (name: string, input: Record<string, unknown>) => {
  const result = parse(name, input)
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'))
}

describe('embeds', () => {
  const send = (embeds: unknown[]) =>
    issuePaths('discord_send_message', { channel_id: CHANNEL, embeds })

  it('accepts an embed with every common part, and keeps keys it does not know', () => {
    const embed = {
      title: 'Release',
      description: 'Notes',
      url: 'https://example.com',
      color: 0x5865f2,
      timestamp: '2030-01-01T00:00:00.000Z',
      footer: { text: 'v2', icon_url: 'https://example.com/i.png' },
      image: { url: 'attachment://chart.png' },
      thumbnail: { url: 'https://example.com/t.png' },
      author: { name: 'Bot', url: 'https://example.com' },
      fields: [{ name: 'Added', value: 'files', inline: true }],
      future_key: 1,
    }
    const result = parse('discord_send_message', { channel_id: CHANNEL, embeds: [embed] })
    expect(result.success && result.data.embeds).toEqual([embed])
  })

  it.each([
    ['a title over 256 characters', [{ title: 'a'.repeat(257) }], 'embeds.0.title'],
    ['a field without a value', [{ fields: [{ name: 'a' }] }], 'embeds.0.fields.0.value'],
    ['a color over 0xffffff', [{ color: 0x1000000 }], 'embeds.0.color'],
  ])('names the field of %s', (_, embeds, path) => {
    expect(send(embeds)).toContain(path)
  })

  it('refuses embeds whose text adds up to more than 6000 characters', () => {
    const result = parse('discord_send_message', {
      channel_id: CHANNEL,
      embeds: [{ description: 'a'.repeat(4000) }, { description: 'b'.repeat(2001) }],
    })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toContain('6000')
  })
})

describe('command options', () => {
  const create = (options: unknown[]) =>
    issuePaths('discord_create_command', {
      application_id: GUILD,
      name: 'admin',
      description: 'Admin',
      options,
    })

  it('accepts subcommands with options and choices', () => {
    expect(
      create([
        {
          type: 1,
          name: 'ban',
          description: 'Ban someone',
          options: [
            { type: 6, name: 'user', description: 'Who', required: true },
            {
              type: 3,
              name: 'reason',
              description: 'Why',
              choices: [{ name: 'Spam', value: 'spam' }],
              max_length: 100,
            },
          ],
        },
      ]),
    ).toEqual([])
  })

  it.each([
    [
      'a name over 32 characters',
      [{ type: 3, name: 'a'.repeat(33), description: 'x' }],
      'options.0.name',
    ],
    ['an unknown option type', [{ type: 12, name: 'a', description: 'x' }], 'options.0.type'],
    [
      'a nested option without a description',
      [{ type: 1, name: 'a', description: 'x', options: [{ type: 3, name: 'b' }] }],
      'options.0.options.0.description',
    ],
  ])('names the field of %s', (_, options, path) => {
    expect(create(options)).toContain(path)
  })
})

describe('AutoMod rules', () => {
  const rule = (input: Record<string, unknown>) =>
    issuePaths('discord_create_automod_rule', {
      guild_id: GUILD,
      name: 'no spam',
      trigger_type: 'keyword',
      ...input,
    })

  it('accepts typed actions and trigger metadata', () => {
    expect(
      rule({
        actions: [
          { type: 1, metadata: { custom_message: 'No' } },
          { type: 2, metadata: { channel_id: CHANNEL } },
          { type: 3, metadata: { duration_seconds: 60 } },
        ],
        trigger_metadata: { keyword_filter: ['spam*'], allow_list: ['spammer'] },
      }),
    ).toEqual([])
  })

  it.each([
    [
      'a custom message over 150 characters',
      { actions: [{ type: 1, metadata: { custom_message: 'a'.repeat(151) } }] },
      'actions.0.metadata.custom_message',
    ],
    ['an unknown action type', { actions: [{ type: 9 }] }, 'actions.0.type'],
    [
      'a keyword over 60 characters',
      { actions: [{ type: 1 }], trigger_metadata: { keyword_filter: ['a'.repeat(61)] } },
      'trigger_metadata.keyword_filter.0',
    ],
  ])('names the field of %s', (_, input, path) => {
    expect(rule(input)).toContain(path)
  })
})

// Some MCP clients cannot follow $ref, so every input schema is written out in full.
it('describes every tool input without $ref', () => {
  const withRef = allTools
    .filter((tool) =>
      JSON.stringify(
        z.toJSONSchema(z.object(tool.input), { io: 'input', unrepresentable: 'any' }),
      ).includes('$ref'),
    )
    .map((tool) => tool.name)
  expect(withRef).toEqual([])
})
