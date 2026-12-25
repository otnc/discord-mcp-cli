import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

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

/** Parses the input as the MCP server would, runs the tool, and returns the body it sends. */
const sentBody = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return (request.mock.calls[0]?.[2] as { body?: unknown } | undefined)?.body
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

describe('components', () => {
  const send = (components: unknown[]) =>
    issuePaths('discord_send_message', { channel_id: CHANNEL, components })

  it('accepts action rows, and a container of sections, media and selects', () => {
    expect(
      send([
        {
          type: 1,
          components: [
            { type: 2, style: 1, label: 'Yes', custom_id: 'yes' },
            { type: 2, style: 5, label: 'Docs', url: 'https://example.com' },
          ],
        },
        {
          type: 17,
          accent_color: 0x5865f2,
          components: [
            {
              type: 9,
              components: [{ type: 10, content: '# Release' }],
              accessory: { type: 11, media: { url: 'attachment://logo.png' } },
            },
            { type: 14, divider: true, spacing: 2 },
            { type: 12, items: [{ media: { url: 'https://example.com/a.png' } }] },
            {
              type: 1,
              components: [
                {
                  type: 3,
                  custom_id: 'pick',
                  options: [{ label: 'A', value: 'a' }],
                },
              ],
            },
            {
              type: 1,
              components: [{ type: 8, custom_id: 'where', channel_types: [0] }],
            },
          ],
        },
      ]),
    ).toEqual([])
  })

  it('accepts overflow menus, collapsibles and thumbnail sizes', () => {
    const menu = {
      type: 25,
      groups: [
        {
          label: 'Manage',
          components: [
            { type: 26, label: 'Edit', custom_id: 'edit', description: 'Change it' },
            { type: 26, label: 'Docs', style: 3, url: 'https://example.com' },
          ],
        },
      ],
    }
    const collapsible = {
      type: 24,
      items: [{ label: 'Details', expanded: true, components: [{ type: 10, content: 'a' }] }],
    }
    expect(
      send([
        { type: 1, components: [{ type: 2, style: 1, custom_id: 'a' }, menu] },
        { type: 9, components: [{ type: 10, content: 'a' }], accessory: menu },
        {
          type: 9,
          components: [{ type: 10, content: 'a' }],
          accessory: { type: 11, media: { url: 'attachment://a.png' }, size: 4 },
        },
        collapsible,
        { type: 17, components: [collapsible] },
      ]),
    ).toEqual([])
  })

  it.each([
    [
      'a collapsible inside a collapsible',
      [
        {
          type: 24,
          items: [{ label: 'a', components: [{ type: 24, items: [] }] }],
        },
      ],
      'components.0.items.0.components.0.type',
    ],
    [
      'an overflow menu with more than 8 items across its groups',
      [
        {
          type: 1,
          components: [
            {
              type: 25,
              groups: Array.from({ length: 3 }, () => ({
                components: Array.from({ length: 3 }, () => ({
                  type: 26,
                  label: 'a',
                  custom_id: 'a',
                })),
              })),
            },
          ],
        },
      ],
      'components.0.components.0.groups',
    ],
    [
      'a thumbnail size over 4',
      [
        {
          type: 9,
          components: [{ type: 10, content: 'a' }],
          accessory: { type: 11, media: { url: 'https://example.com/a.png' }, size: 5 },
        },
      ],
      'components.0.accessory.size',
    ],
    [
      'a button label over 80 characters',
      [{ type: 1, components: [{ type: 2, style: 1, custom_id: 'a', label: 'a'.repeat(81) }] }],
      'components.0.components.0.label',
    ],
    [
      'a string select without options',
      [{ type: 1, components: [{ type: 3, custom_id: 'a' }] }],
      'components.0.components.0.options',
    ],
    [
      'text display over 4000 characters in a container',
      [{ type: 17, components: [{ type: 10, content: 'a'.repeat(4001) }] }],
      'components.0.components.0.content',
    ],
    [
      'a button outside an action row',
      [{ type: 2, style: 1, custom_id: 'a' }],
      'components.0.type',
    ],
    [
      'a section without an accessory',
      [{ type: 9, components: [{ type: 10, content: 'a' }] }],
      'components.0.accessory',
    ],
  ])('names the field of %s', (_, components, path) => {
    expect(send(components)).toContain(path)
  })
})

describe('polls', () => {
  const send = (poll: unknown) => issuePaths('discord_send_message', { channel_id: CHANNEL, poll })

  it('accepts a poll with emoji answers', () => {
    expect(
      send({
        question: { text: 'Lunch?' },
        answers: [{ poll_media: { text: 'Pizza', emoji: { name: '🍕' } } }],
        duration: 1,
        allow_multiselect: true,
      }),
    ).toEqual([])
  })

  it.each([
    ['no answers', { question: { text: 'a' }, answers: [] }, 'poll.answers'],
    [
      'a duration over 32 days',
      { question: { text: 'a' }, answers: [{ poll_media: { text: 'a' } }], duration: 769 },
      'poll.duration',
    ],
    ['a question without text', { question: {}, answers: [] }, 'poll.question.text'],
  ])('names the field of %s', (_, poll, path) => {
    expect(send(poll)).toContain(path)
  })
})

describe('onboarding prompts', () => {
  const prompt = {
    id: CHANNEL,
    title: 'What brings you here?',
    options: [{ title: 'Games', emoji_name: '🎮', role_ids: [GUILD] }],
  }

  it('sends the prompt type by its number', async () => {
    expect(
      await sentBody('discord_edit_onboarding', {
        guild_id: GUILD,
        prompts: [{ ...prompt, type: 'dropdown' }, prompt],
      }),
    ).toEqual({
      prompts: [
        { ...prompt, type: 1 },
        { ...prompt, type: undefined },
      ],
      mode: undefined,
    })
  })

  it.each([
    ['a prompt without options', [{ ...prompt, options: [] }], 'prompts.0.options'],
    [
      'an option title over 50 characters',
      [{ ...prompt, options: [{ title: 'a'.repeat(51) }] }],
      'prompts.0.options.0.title',
    ],
    ['an unknown prompt type', [{ ...prompt, type: 'checkbox' }], 'prompts.0.type'],
  ])('names the field of %s', (_, prompts, path) => {
    expect(issuePaths('discord_edit_onboarding', { guild_id: GUILD, prompts })).toContain(path)
  })
})

describe('other nested objects', () => {
  it('types the install settings of each integration type', () => {
    const edit = (config: unknown) =>
      issuePaths('discord_edit_application', { integration_types_config: config })
    expect(
      edit({
        0: {
          oauth2_install_params: { scopes: ['bot', 'applications.commands'], permissions: '2048' },
        },
        1: { oauth2_install_params: null },
      }),
    ).toEqual([])
    expect(
      edit({ 0: { oauth2_install_params: { scopes: ['identify'], permissions: '0' } } }),
    ).toContain('integration_types_config.0.oauth2_install_params.scopes.0')
  })

  it('types the payload of an interaction response', () => {
    const respond = (data: unknown) =>
      issuePaths('discord_respond_to_interaction', {
        interaction_id: CHANNEL,
        interaction_token: 'token',
        type: 8,
        data,
      })
    expect(respond({ choices: [{ name: 'One', value: 1 }] })).toEqual([])
    expect(respond({ choices: [{ name: 'a'.repeat(101), value: 1 }] })).toContain(
      'data.choices.0.name',
    )
    expect(respond({ title: 'a'.repeat(46) })).toContain('data.title')
  })

  it('types Slack attachments', () => {
    const slack = (attachments: unknown[]) =>
      issuePaths('discord_execute_slack_webhook', { attachments })
    expect(
      slack([{ title: 'Build', color: '#36a64f', fields: [{ name: 'a', value: 'b' }] }]),
    ).toEqual([])
    expect(slack([{ color: 'green' }])).toContain('attachments.0.color')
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
