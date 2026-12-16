import { z } from 'zod'
import { DATA_URI, dataUriToBlob } from '../data-uri/data-uri-to-blob'
import type { FileAttachment } from '../rest/rest-client'

const fileFields = {
  filename: z
    .string()
    .min(1)
    .describe(
      'Name with its extension, such as chart.png; an embed shows it as attachment://chart.png',
    ),
  description: z.string().max(1024).optional().describe('Alt text of the file'),
  is_spoiler: z.boolean().optional().describe('Mark the file as a spoiler, blurred until clicked'),
}

/**
 * Files to attach to a message, each given as text or as a base64 data URI.
 * The `files` format lets `discord-cli` read them from file paths instead.
 */
export const messageFiles = z
  .array(
    z.union([
      z.strictObject({
        ...fileFields,
        text: z.string().describe('The contents as UTF-8 text, such as Markdown or CSV'),
      }),
      z.strictObject({
        ...fileFields,
        data: z
          .string()
          .regex(DATA_URI)
          .describe('The contents as a base64 data URI, such as data:image/png;base64,iVBORw0...'),
      }),
    ]),
  )
  .max(10)
  .meta({ format: 'files' })
  .optional()
  .describe('Files to attach, up to 10, such as images, documents or a long review as a .md file')

export type MessageFile = NonNullable<z.infer<typeof messageFiles>>[number]

/**
 * Turns message files into the `attachments` of the message body and the
 * uploads of the multipart request, which Discord matches by index.
 *
 * @example
 * const { attachments, uploads } = attachmentUploads([{ filename: 'review.md', text: '# Review' }])
 * await rest.request('POST', `/channels/${channelId}/messages`, { body: { attachments }, files: uploads })
 */
export const attachmentUploads = (files: readonly MessageFile[]) => ({
  attachments: files.map(({ filename, description, is_spoiler }, id) => ({
    id,
    filename,
    description,
    is_spoiler,
  })),
  uploads: files.map(
    (file): FileAttachment => ({
      name: file.filename,
      data:
        'text' in file
          ? new Blob([file.text], { type: 'text/plain;charset=utf-8' })
          : dataUriToBlob(file.data),
    }),
  ),
})
