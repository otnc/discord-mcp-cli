/** The most characters a regular message can hold. */
export const MESSAGE_CONTENT_LIMIT = 2000

// A language is a short word that ends the fence's line. Taking any word as one would
// reopen the block with it at the start of every part, which can outgrow the part itself.
const FENCE = /```(?:(\w{1,32})(?=\n))?/g
const FENCE_CLOSE = '\n```'

/** The opening fence, such as "```ts", of a code block left open at the end of `text`. */
const openFenceAfter = (text: string, openFence: string) => {
  let open = openFence
  for (const [, language = ''] of text.matchAll(FENCE)) open = open ? '' : `\`\`\`${language}`
  return open
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff

/** Where to end a part of at most `budget` characters, and where the next part starts. */
const breakPoint = (text: string, requestedBudget: number) => {
  // A code block language longer than the whole part would leave no room; still make progress.
  const budget = Math.max(1, requestedBudget)
  for (const separator of ['\n', ' ']) {
    const index = text.lastIndexOf(separator, budget)
    if (index > 0) return { end: index, next: index + 1 }
  }
  const end = isHighSurrogate(text.charCodeAt(budget - 1)) && budget > 1 ? budget - 1 : budget
  return { end, next: end }
}

/**
 * Splits text into parts that each fit in one message, breaking at a line
 * break, else at a space, else mid-word without cutting a surrogate pair. A
 * code block that spans a break is closed at the end of the part and reopened,
 * with its language, at the start of the next one. Whitespace left after the
 * last break is dropped rather than sent as a part of its own.
 *
 * @example
 * for (const content of splitMessage(longText)) {
 *   await rest.request('POST', `/channels/${channelId}/messages`, { body: { content } })
 * }
 */
export const splitMessage = (text: string, maxLength = MESSAGE_CONTENT_LIMIT) => {
  const parts: string[] = []
  let rest = text
  let openFence = ''
  while (true) {
    const prefix = openFence ? `${openFence}\n` : ''
    if (prefix.length + rest.length <= maxLength) {
      parts.push(prefix + rest)
      return parts
    }
    let cut = breakPoint(rest, maxLength - prefix.length)
    let fenceAfter = openFenceAfter(rest.slice(0, cut.end), openFence)
    if (fenceAfter) {
      // Make room for the closing fence, which may move the break into another block.
      cut = breakPoint(rest, maxLength - prefix.length - FENCE_CLOSE.length)
      fenceAfter = openFenceAfter(rest.slice(0, cut.end), openFence)
    }
    parts.push(prefix + rest.slice(0, cut.end) + (fenceAfter ? FENCE_CLOSE : ''))
    rest = rest.slice(cut.next)
    // Discord refuses a message of only whitespace, which a trailing line break would leave.
    if (rest.trim() === '') return parts
    openFence = fenceAfter
  }
}
