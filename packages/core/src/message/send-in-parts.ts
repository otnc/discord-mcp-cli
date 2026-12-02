import { splitMessage } from './split-message'

export type MessageParts = {
  content?: string
  /** Fields sent with every part, such as a webhook `username`. */
  every?: Record<string, unknown>
  /** Fields sent only with the first part, such as `message_reference`. */
  first?: Record<string, unknown>
  /** Fields sent only with the last part, such as `embeds`, so they follow the whole text. */
  last?: Record<string, unknown>
}

/**
 * Sends `content` as consecutive messages through `post`, splitting it with
 * `splitMessage`, and resolves to every response in order. If a part after the
 * first fails, the error says how many parts were already sent, since those
 * stay in the channel; a failure on the first part rejects with the error as is.
 *
 * @example
 * const messages = await sendInParts(
 *   (body) => rest.request('POST', `/channels/${channelId}/messages`, { body }),
 *   { content: longText, first: { message_reference: { message_id: replyTo } } },
 * )
 */
export const sendInParts = async (
  post: (body: Record<string, unknown>) => Promise<unknown>,
  { content, every, first, last }: MessageParts,
) => {
  const contents = content === undefined || content === '' ? [content] : splitMessage(content)
  const sent: unknown[] = []
  for (const [index, partContent] of contents.entries()) {
    const body = {
      ...every,
      ...(index === 0 ? first : {}),
      ...(index === contents.length - 1 ? last : {}),
      content: partContent,
    }
    try {
      sent.push(await post(body))
    } catch (error) {
      if (index === 0) throw error
      throw new Error(
        `Sent ${index} of ${contents.length} parts before this error: ${(error as Error).message}`,
        { cause: error },
      )
    }
  }
  return sent
}
