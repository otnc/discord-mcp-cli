import { describe, expect, it } from 'vitest'
import { parseQuery } from './parse-query'

describe('parseQuery', () => {
  it('keeps single values as strings and repeated names as arrays', () => {
    expect(parseQuery('limit=50&ids=1&ids=2')).toEqual({ limit: '50', ids: ['1', '2'] })
  })

  it('accepts a leading question mark and decodes values', () => {
    expect(parseQuery('?query=hello%20world&before=1')).toEqual({
      query: 'hello world',
      before: '1',
    })
  })

  it('reads an empty string as no parameters', () => {
    expect(parseQuery('')).toEqual({})
  })
})
