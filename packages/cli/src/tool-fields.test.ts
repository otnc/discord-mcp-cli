import { allTools } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { describeToolFields, readToolInput, toolFieldArgs } from './tool-fields'

const ID = '123456789012345678'
const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}
const fieldsOf = (name: string) => describeToolFields(toolNamed(name).input)
const field = (toolName: string, name: string) =>
  fieldsOf(toolName).find((candidate) => candidate.name === name)

describe('describeToolFields', () => {
  it('maps each kind of input property to an option', () => {
    expect(field('discord_send_message', 'channel_id')).toMatchObject({
      flag: 'channel-id',
      kind: 'string',
      required: true,
      nullable: false,
    })
    expect(field('discord_send_message', 'embeds')).toMatchObject({ kind: 'json', required: false })
    expect(field('discord_search_messages', 'limit')).toMatchObject({ kind: 'number' })
    expect(field('discord_search_messages', 'pinned')).toMatchObject({ kind: 'boolean' })
    expect(field('discord_search_messages', 'author_ids')).toMatchObject({ kind: 'list' })
    expect(field('discord_search_messages', 'has')).toMatchObject({ kind: 'list' })
    expect(field('discord_search_messages', 'sort_by')).toMatchObject({
      kind: 'enum',
      options: ['timestamp', 'relevance'],
    })
    expect(field('discord_edit_channel', 'parent_id')).toMatchObject({
      kind: 'string',
      nullable: true,
    })
  })

  it('gives every tool options that do not clash with the shared ones', () => {
    const shared = ['profile', 'config', 'token', 'token-env', 'token-type', 'json', 'yes']
    const clashes = allTools.flatMap((tool) =>
      describeToolFields(tool.input)
        .filter((candidate) => shared.includes(candidate.flag))
        .map((candidate) => `${tool.name} --${candidate.flag}`),
    )
    expect(clashes).toEqual([])
  })
})

describe('toolFieldArgs', () => {
  it('declares enums with their options and notes how lists and JSON are written', () => {
    const args = toolFieldArgs(fieldsOf('discord_search_messages'))
    expect(args['sort-by']).toMatchObject({ type: 'enum', options: ['timestamp', 'relevance'] })
    expect(args['author-ids']).toMatchObject({ type: 'string' })
    expect(args['author-ids'].description).toContain('(comma-separated)')
    expect(args.has.description).toContain('(comma-separated: image, sound, video,')
    expect(args['guild-id']).toMatchObject({ required: true })
  })
})

describe('readToolInput', () => {
  it('reads numbers, lists, booleans and JSON from option text', () => {
    const tool = toolNamed('discord_search_messages')
    expect(
      readToolInput(tool.input, describeToolFields(tool.input), {
        'guild-id': ID,
        limit: '5',
        'author-ids': `${ID}, 223456789012345678`,
        has: 'image,link',
        pinned: true,
      }),
    ).toEqual({
      guild_id: ID,
      limit: 5,
      author_ids: [ID, '223456789012345678'],
      has: ['image', 'link'],
      pinned: true,
    })
    const send = toolNamed('discord_send_message')
    expect(
      readToolInput(send.input, describeToolFields(send.input), {
        'channel-id': ID,
        embeds: '[{"title":"hi"}]',
      }),
    ).toEqual({ channel_id: ID, embeds: [{ title: 'hi' }] })
  })

  it('reads the text null as null where null is allowed', () => {
    const tool = toolNamed('discord_edit_channel')
    expect(
      readToolInput(tool.input, describeToolFields(tool.input), {
        'channel-id': ID,
        'parent-id': 'null',
      }),
    ).toMatchObject({ parent_id: null })
  })

  it('names the options that are wrong', () => {
    const tool = toolNamed('discord_search_messages')
    const fields = describeToolFields(tool.input)
    expect(() => readToolInput(tool.input, fields, { limit: '500' })).toThrow(
      /^--guild-id: .*\n--limit: /,
    )
    const send = toolNamed('discord_send_message')
    expect(() =>
      readToolInput(send.input, describeToolFields(send.input), {
        'channel-id': ID,
        embeds: '[{',
      }),
    ).toThrow(/^--embeds is not valid JSON/)
  })
})
