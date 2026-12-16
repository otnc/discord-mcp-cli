import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
    expect(field('discord_edit_channel', 'rtc_region')).toMatchObject({
      kind: 'string',
      nullable: true,
    })
    expect(field('discord_create_sticker', 'file')).toMatchObject({ kind: 'file' })
    expect(field('discord_edit_profile', 'avatar')).toMatchObject({ kind: 'file', nullable: true })
  })

  it('gives every tool options that do not clash with the shared ones', () => {
    const shared = [
      'profile',
      'config',
      'token',
      'token-env',
      'token-type',
      'json',
      'yes',
      'read-only',
    ]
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

  describe('a file option', () => {
    const sticker = toolNamed('discord_create_sticker')
    const read = (file: string) =>
      readToolInput(sticker.input, describeToolFields(sticker.input), {
        'guild-id': ID,
        name: 'wave',
        tags: 'wave',
        file,
      })
    const writeFile = (name: string, bytes: string) => {
      const path = join(mkdtempSync(join(tmpdir(), 'discord-cli-')), name)
      writeFileSync(path, bytes)
      return path
    }

    it.each([
      ['wave.png', 'data:image/png;base64,UE5H'],
      ['wave.GIF', 'data:image/gif;base64,UE5H'],
      ['wave.json', 'data:application/json;base64,UE5H'],
    ])('reads %s from its path as a data URI', (name, uri) => {
      expect(read(writeFile(name, 'PNG')).file).toBe(uri)
    })

    it('takes a data URI as it is', () => {
      expect(read('data:image/png;base64,UE5H').file).toBe('data:image/png;base64,UE5H')
    })

    it('names the option when the file has a type it cannot send', () => {
      expect(() => read(writeFile('wave.bmp', 'BMP'))).toThrow(
        '--file: wave.bmp is not a .png, .apng, .jpg, .jpeg, .gif, .webp, .avif or .json file',
      )
    })

    it('names the option when the file cannot be read', () => {
      expect(() => read(join(tmpdir(), 'no-such-dir-discord-cli', 'wave.png'))).toThrow(
        /^--file: cannot read /,
      )
    })

    it('notes in the help that it takes a path', () => {
      expect(toolFieldArgs(describeToolFields(sticker.input)).file.description).toContain(
        '(file path or data URI)',
      )
    })
  })

  describe('a files option', () => {
    const send = toolNamed('discord_send_message')
    const read = (files: string) =>
      readToolInput(send.input, describeToolFields(send.input), { 'channel-id': ID, files })
    const directory = mkdtempSync(join(tmpdir(), 'discord-cli-'))
    writeFileSync(join(directory, 'review.md'), '# Review')
    writeFileSync(join(directory, 'chart.png'), 'PNG')

    it('is its own kind of option', () => {
      expect(field('discord_send_message', 'files')).toMatchObject({ kind: 'files' })
    })

    // Discord types an attachment by its file name, so every file goes as octet-stream.
    it('reads comma-separated paths into files named after them', () => {
      expect(
        read(`${join(directory, 'review.md')}, ${join(directory, 'chart.png')}`).files,
      ).toEqual([
        { filename: 'review.md', data: 'data:application/octet-stream;base64,IyBSZXZpZXc=' },
        { filename: 'chart.png', data: 'data:application/octet-stream;base64,UE5H' },
      ])
    })

    it('takes JSON as it is, for text contents or alt text', () => {
      expect(read('[{"filename":"a.md","text":"# A","description":"A"}]').files).toEqual([
        { filename: 'a.md', text: '# A', description: 'A' },
      ])
    })

    it('names the option when a file cannot be read', () => {
      expect(() => read(join(directory, 'missing.md'))).toThrow(/^--files: cannot read /)
    })

    it('notes in the help that it takes paths', () => {
      expect(toolFieldArgs(describeToolFields(send.input)).files.description).toContain(
        '(comma-separated file paths, or JSON)',
      )
    })
  })

  describe('a list option whose items can be objects', () => {
    const edit = toolNamed('discord_edit_message')
    const read = (keepAttachments: string) =>
      readToolInput(edit.input, describeToolFields(edit.input), {
        'channel-id': ID,
        'message-id': '223456789012345678',
        'keep-attachments': keepAttachments,
      })

    it('is a list that also takes JSON', () => {
      expect(field('discord_edit_message', 'keep_attachments')).toMatchObject({
        kind: 'list',
        jsonList: true,
      })
      expect(
        toolFieldArgs(describeToolFields(edit.input))['keep-attachments'].description,
      ).toContain('(comma-separated, or JSON)')
    })

    it('reads comma-separated IDs as before', () => {
      expect(read(`${ID}, 223456789012345678`).keep_attachments).toEqual([ID, '223456789012345678'])
    })

    it('reads JSON for items that change a kept attachment', () => {
      expect(read(`[{"id":"${ID}","is_spoiler":true}]`).keep_attachments).toEqual([
        { id: ID, is_spoiler: true },
      ])
    })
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
