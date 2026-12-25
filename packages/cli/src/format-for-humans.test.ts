import { describe, expect, it } from 'vitest'
import { formatForHumans } from './format-for-humans'

describe('formatForHumans', () => {
  it('says Done. for a result with no body', () => {
    expect(formatForHumans(undefined)).toBe('Done.')
  })

  it('gives one line per item, named by whatever the item calls itself', () => {
    expect(
      formatForHumans([
        { id: '1', name: 'general', type: 0 },
        { user: { id: '2', username: 'ann' }, nick: 'Annie', roles: [] },
        { id: '3', author: { username: 'bob' }, content: 'hello\nworld' },
        { code: 'abc', uses: 1 },
      ]),
    ).toBe(['1  general', '2  Annie', '3  bob: hello world', 'abc'].join('\n'))
  })

  it('shortens long content to one line', () => {
    const line = formatForHumans([{ id: '1', content: 'x'.repeat(300) }])
    expect(line).toBe(`1  ${'x'.repeat(99)}…`)
  })

  it('says (none) for an empty list', () => {
    expect(formatForHumans([])).toBe('(none)')
  })

  it('lists the properties of an object, skipping empty ones and expanding item lists', () => {
    expect(
      formatForHumans({
        total_results: 2,
        topic: null,
        messages: [
          { id: '10', author: { username: 'ann' }, content: 'hi' },
          { id: '11', author: { username: 'bob' }, content: 'yo' },
        ],
      }),
    ).toBe(
      [
        'total_results: 2',
        'messages: 2 items',
        '',
        'messages:',
        '  10  ann: hi',
        '  11  bob: yo',
      ].join('\n'),
    )
  })

  it('summarizes a nested object on its line', () => {
    expect(formatForHumans({ id: '5', owner: { id: '6', username: 'ann' } })).toBe(
      'id: 5\nowner: 6  ann',
    )
  })

  it('leaves control characters out of content, names, ids and nested objects', () => {
    const clear = '\u001b[2J'
    expect(
      formatForHumans([
        { id: '1', author: { username: `ann${clear}` }, content: `a${clear}b\u0007\u007f\u009bc` },
        { id: `2${clear}`, name: `gen${clear}eral` },
        { user: { id: '3', username: `bob${clear}` } },
        { flags: `x\u009by` },
      ]),
    ).toBe(['1  ann[2J: a[2Jbc', '2[2J  gen[2Jeral', '3  bob[2J', '{"flags":"xy"}'].join('\n'))
    expect(formatForHumans({ topic: `a${clear}b`, owner: { id: '6', name: `x${clear}` } })).toBe(
      'topic: a[2Jb\nowner: 6  x[2J',
    )
  })

  it('keeps a name on its own line', () => {
    expect(formatForHumans([{ id: '1', name: 'general\r\n2  fake' }])).toBe('1  general 2 fake')
  })

  it('leaves control characters out of a plain string but keeps its lines and tabs', () => {
    expect(formatForHumans('one\ttab\r\ntwo\n\u001b]0;title\u0007three\rfour')).toBe(
      'one\ttab\ntwo\n]0;titlethree\nfour',
    )
  })
})
