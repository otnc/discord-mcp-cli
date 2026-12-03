import { describe, expect, it } from 'vitest'
import { HostListSchema } from './host-list-schema'

describe('HostListSchema', () => {
  it('reads hostnames in lowercase, skipping blanks', () => {
    expect(HostListSchema.parse(' MCP.example.com, ,localhost,[::1] ')).toEqual([
      'mcp.example.com',
      'localhost',
      '[::1]',
    ])
  })

  it('reads an empty list as unset', () => {
    expect(HostListSchema.parse(' , ')).toBeUndefined()
  })

  it.each(['mcp.example.com:443', 'https://mcp.example.com', '::1', 'a b'])(
    'refuses %s',
    (value) => {
      expect(HostListSchema.safeParse(value).success).toBe(false)
    },
  )
})
