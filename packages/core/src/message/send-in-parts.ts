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
 * `splitMessage`, and resolves to every response in order. `post` learns
 * which part is the last, which carries the uploads that go with `last`. If a part after the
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
  post: (body: Record<string, unknown>, isLast: boolean) => Promise<unknown>,
  { content, every, first, last }: MessageParts,
) => {
  const contents = content === undefined || content === '' ? [content] : splitMessage(content)
  const sent: unknown[] = []
  for (const [index, partContent] of contents.entries()) {
    const isLast = index === contents.length - 1
    const body = {
      ...every,
      ...(index === 0 ? first : {}),
      ...(isLast ? last : {}),
      content: partContent,
    }
    try {
      sent.push(await post(body, isLast))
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
