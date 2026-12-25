const MAX_TEXT = 100

type Item = Record<string, unknown>

const isItem = (value: unknown): value is Item =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Discord text comes from other people, so an escape sequence in it must not
// reach the terminal, where it could clear the screen or change the title.
const withoutControls = (text: string) => text.replace(/(?!\s)\p{Cc}/gu, '')

const flatten = (text: string) => withoutControls(text).replace(/\s+/g, ' ').trim()

const oneLine = (text: string) => {
  const flat = flatten(text)
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1)}…` : flat
}

const textAt = (item: Item, ...path: string[]) => {
  const value = path.reduce<unknown>(
    (parent, key) => (isItem(parent) ? parent[key] : undefined),
    item,
  )
  return typeof value === 'string' && value !== '' ? value : undefined
}

// Messages, members, users, channels, roles, invites and events each name
// themselves through a different property, so the first one present wins.
const summarize = (item: Item) => {
  const id = textAt(item, 'id') ?? textAt(item, 'user', 'id') ?? textAt(item, 'code')
  const name =
    textAt(item, 'name') ??
    textAt(item, 'nick') ??
    textAt(item, 'global_name') ??
    textAt(item, 'username') ??
    textAt(item, 'user', 'username')
  const author = textAt(item, 'author', 'username')
  const content = textAt(item, 'content')
  const words = [
    id === undefined ? undefined : flatten(id),
    name === undefined ? undefined : flatten(name),
    content === undefined
      ? undefined
      : `${author === undefined ? '' : `${flatten(author)}: `}${oneLine(content)}`,
  ].filter((word) => word !== undefined)
  return words.length > 0 ? words.join('  ') : oneLine(JSON.stringify(item))
}

const describeValue = (value: unknown) => {
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'}`
  if (isItem(value)) return summarize(value)
  return oneLine(String(value))
}

const listLines = (items: readonly unknown[]) =>
  items.length === 0
    ? ['(none)']
    : items.map((item) => (isItem(item) ? summarize(item) : describeValue(item)))

/**
 * Renders a tool result for a person: one line per item of a list, or one
 * `key: value` line per property of an object, with a list property such as
 * search results expanded below. Control characters are left out. `--json`
 * prints the full result instead.
 *
 * @example
 * formatForHumans([{ id: '1', name: 'general' }]) // => '1  general'
 */
export const formatForHumans = (result: unknown) => {
  if (result === undefined) return 'Done.'
  if (Array.isArray(result)) return listLines(result).join('\n')
  // A lone carriage return would let the text overwrite its own line.
  if (!isItem(result)) return withoutControls(String(result)).replace(/\r\n?|[\v\f]/g, '\n')
  const lines = Object.entries(result)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${flatten(key)}: ${describeValue(value)}`)
  const lists = Object.entries(result).filter(
    (entry): entry is [string, unknown[]] => Array.isArray(entry[1]) && entry[1].some(isItem),
  )
  for (const [key, items] of lists)
    lines.push('', `${flatten(key)}:`, ...listLines(items).map((line) => `  ${line}`))
  return lines.join('\n')
}
