import { describe, expect, it } from 'vitest'
import { splitMessage } from './split-message'

describe('splitMessage', () => {
  it('keeps a message that fits as one part', () => {
    expect(splitMessage('a'.repeat(2000))).toEqual(['a'.repeat(2000)])
  })

  it('splits a message over 2000 characters by default', () => {
    expect(splitMessage('a'.repeat(2001))).toEqual(['a'.repeat(2000), 'a'])
  })

  it('breaks at the last line break that fits, dropping that line break', () => {
    expect(splitMessage('aaaa\nbbbb\ncccc', 10)).toEqual(['aaaa\nbbbb', 'cccc'])
  })

  it('breaks at the last space when no line break fits', () => {
    expect(splitMessage('aaa bbb ccc ddd', 8)).toEqual(['aaa bbb', 'ccc ddd'])
  })

  it('cuts a word that is longer than a part', () => {
    expect(splitMessage('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij'])
  })

  it('does not cut an emoji in half', () => {
    expect(splitMessage('abc😀def', 4)).toEqual(['abc', '😀de', 'f'])
  })

  it('closes a code block at the break and reopens it with its language', () => {
    const text = 'Intro\n```ts\nline 0\nline 1\nline 2\nline 3\n```\nOutro'
    expect(splitMessage(text, 30)).toEqual([
      'Intro\n```ts\nline 0\nline 1\n```',
      '```ts\nline 2\nline 3\n```\nOutro',
    ])
  })

  it('never returns a part over the limit, even with many code blocks', () => {
    const text = Array.from({ length: 300 }, (_, i) => `${'word '.repeat(i % 13)}\n\`\`\`\n`).join(
      '',
    )
    const parts = splitMessage(text, 100)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(100)
  })

  // The word after a fence is its language only on the fence's own line; reopening a whole word
  // as the language would repeat it at the start of every part.
  it('reopens a code block without a language when the fence is not on a line of its own', () => {
    const parts = splitMessage(`\`\`\`${'x'.repeat(250)}`, 100)
    expect(parts.map((part) => part.length)).toEqual([100, 100, 69])
    expect(parts[1]?.startsWith('```\n')).toBe(true)
  })

  it('reopens a code block without a language longer than any real one', () => {
    const parts = splitMessage(`\`\`\`${'x'.repeat(120)}\n${'y'.repeat(150)}`, 100)
    for (const part of parts) expect(part.length).toBeLessThanOrEqual(100)
    expect(parts.length).toBeLessThan(6)
  })

  // Discord refuses a message with nothing but whitespace.
  it.each([
    ['a line break', `${'a'.repeat(10)}\n`, ['a'.repeat(10)]],
    ['a code block and a line break', '```\naaaa\n```\n', ['```\naaaa\n```']],
    ['spaces', `${'a'.repeat(10)}   `, ['a'.repeat(10)]],
  ])('leaves out a last part that would hold only %s', (_, text, parts) => {
    expect(splitMessage(text, text.trimEnd().length)).toEqual(parts)
  })
})
