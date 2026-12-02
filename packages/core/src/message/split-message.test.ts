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
})
