import { allTools } from '@djsk/discord-mcp-cli-core'
import { describe, expect, it } from 'vitest'
import { redactInput } from './redact-input'

describe('redactInput', () => {
  it.each([
    ['/webhooks/123/secret-token?wait=true', '/webhooks/123/[redacted]?wait=true'],
    ['/interactions/123/secret-token/callback', '/interactions/123/[redacted]/callback'],
    ['/channels/123/messages', '/channels/123/messages'],
  ])('masks the token in the path %s', (path, expected) => {
    expect(redactInput({ method: 'POST', path })).toEqual({ method: 'POST', path: expected })
  })

  it('keeps other arguments, and credentials that were cleared', () => {
    const input = { content: 'my token', limit: 5, secret: null, nested: { ids: ['1'] } }
    expect(redactInput(input)).toEqual(input)
  })

  it('redacts every tool argument named like a credential', () => {
    const credentials = allTools
      .flatMap((tool) => Object.keys(tool.input))
      .filter((name) => /token|secret|password/.test(name))
    expect(credentials).toContain('access_tokens')
    for (const name of credentials) {
      expect(redactInput({ [name]: 'value' })).toEqual({ [name]: '[redacted]' })
    }
  })
})
