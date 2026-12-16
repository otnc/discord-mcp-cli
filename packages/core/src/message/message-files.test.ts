import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { attachmentUploads, messageFiles } from './message-files'

const parseFiles = (files: unknown) => z.safeParse(messageFiles, files)

describe('messageFiles', () => {
  it.each([
    ['text', [{ filename: 'review.md', text: '# Review' }]],
    ['data', [{ filename: 'chart.png', data: 'data:image/png;base64,iVBORw0KGgo=' }]],
    ['a data URI of any type', [{ filename: 'a.zip', data: 'data:application/zip;base64,UEs=' }]],
  ])('accepts a file given as %s', (_, files) => {
    expect(parseFiles(files).success).toBe(true)
  })

  it.each([
    ['both text and data', { filename: 'a.txt', text: 'a', data: 'data:text/plain;base64,YQ==' }],
    ['neither text nor data', { filename: 'a.txt' }],
    ['data that is not a base64 data URI', { filename: 'a.png', data: 'iVBORw0KGgo=' }],
    ['an empty file name', { filename: '', text: 'a' }],
    ['a spoiler mark that is not a boolean', { filename: 'a.txt', text: 'a', is_spoiler: 'yes' }],
  ])('rejects a file with %s', (_, file) => {
    expect(parseFiles([file]).success).toBe(false)
  })

  it('rejects more than 10 files, the most one message can carry', () => {
    expect(
      parseFiles(Array.from({ length: 11 }, () => ({ filename: 'a.txt', text: 'a' }))).success,
    ).toBe(false)
  })
})

describe('attachmentUploads', () => {
  it('numbers the attachments in upload order and keeps their bytes', async () => {
    const { attachments, uploads } = attachmentUploads([
      { filename: 'review.md', text: '# Résumé', description: 'The review', is_spoiler: true },
      { filename: 'chart.png', data: 'data:image/png;base64,iVBORw0KGgo=' },
    ])
    expect(attachments).toEqual([
      { id: 0, filename: 'review.md', description: 'The review', is_spoiler: true },
      { id: 1, filename: 'chart.png', description: undefined, is_spoiler: undefined },
    ])
    expect(uploads.map(({ name }) => name)).toEqual(['review.md', 'chart.png'])
    expect(await uploads[0]?.data.text()).toBe('# Résumé')
    expect([
      ...new Uint8Array((await uploads[1]?.data.arrayBuffer()) ?? new ArrayBuffer()),
    ]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(uploads[1]?.data.type).toBe('image/png')
  })
})
