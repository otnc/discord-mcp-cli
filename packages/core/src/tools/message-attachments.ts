import { z } from 'zod'
import { attachmentUploads, type MessageFile } from '../message/message-files'
import { snowflake } from './fields'

export const keepAttachments = z
  .array(snowflake('Attachment'))
  .max(10)
  .optional()
  .describe(
    'IDs of the attachments to keep; the others are removed. Left out, all stay, even when files are added',
  )

export const updateAttachments = z
  .array(
    z.strictObject({
      id: snowflake('Attachment'),
      description: z.string().max(1024).optional().describe('New alt text'),
      is_spoiler: z
        .boolean()
        .optional()
        .describe('Blur the attachment until clicked, or unblur it'),
    }),
  )
  .max(10)
  .optional()
  .describe('Changes to the alt text or spoiler of attachments that stay on the message')

const MessageAttachmentsSchema = z.object({ attachments: z.array(z.object({ id: z.string() })) })

/** The IDs of the attachments on a message as Discord returns it. */
export const attachmentIdsOf = (message: unknown) =>
  MessageAttachmentsSchema.parse(message).attachments.map(({ id }) => id)

/**
 * The `attachments` and uploads of an edit body. Discord keeps only the
 * attachments listed, so when `keep` is left out but attachments change or
 * files are added, `currentAttachmentIds` is asked for those already on the
 * message. Gives nothing to send when the edit leaves attachments alone.
 * Throws when a change names an attachment that does not stay.
 *
 * @example
 * await editedAttachments(
 *   { keep: undefined, changes: [{ id: '1234...', is_spoiler: true }], files: [{ filename: 'b.md', text: 'b' }] },
 *   async () => ['1234...'],
 * )
 * // => { attachments: [{ id: '1234...', is_spoiler: true }, { id: 0, filename: 'b.md', ... }], uploads: [...] }
 */
export const editedAttachments = async (
  {
    keep,
    changes,
    files,
  }: {
    keep: readonly string[] | undefined
    changes: z.infer<typeof updateAttachments>
    files: readonly MessageFile[] | undefined
  },
  currentAttachmentIds: () => Promise<readonly string[]>,
) => {
  if (keep === undefined && changes === undefined && files === undefined) {
    return { attachments: undefined, uploads: undefined }
  }
  const keptIds = keep ?? (await currentAttachmentIds())
  const dropped = changes?.find(({ id }) => !keptIds.includes(id))
  if (dropped !== undefined) {
    throw new Error(
      `update_attachments changes attachment ${dropped.id}, which is not on the message or not in keep_attachments.`,
    )
  }
  const upload = files && attachmentUploads(files)
  return {
    attachments: [
      ...keptIds.map((id) => ({ ...changes?.find((change) => change.id === id), id })),
      ...(upload?.attachments ?? []),
    ],
    uploads: upload?.uploads,
  }
}
