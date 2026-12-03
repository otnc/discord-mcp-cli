import { describe, expect, it } from 'vitest'
import { createSecret } from '../secret'
import { DEFAULT_BOT_INTENTS } from './gateway-intents'
import { identifyPayload } from './identify-payload'

describe('identifyPayload', () => {
  it('names the bot intents and the library', () => {
    expect(
      identifyPayload({
        type: 'bot',
        token: createSecret('bot-token'),
        intents: DEFAULT_BOT_INTENTS,
        os: 'linux',
      }),
    ).toEqual({
      token: 'bot-token',
      intents: 46593,
      properties: { os: 'linux', browser: 'discord-mcp-cli', device: 'discord-mcp-cli' },
    })
  })

  it('identifies a user session with the web client super properties and no intents', () => {
    const superProperties = { os: 'Windows', browser: 'Chrome', client_build_number: 1 }
    const payload = identifyPayload({
      type: 'user',
      token: createSecret('user-token'),
      superProperties,
    })
    expect(payload).toEqual({
      token: 'user-token',
      capabilities: 527,
      properties: superProperties,
      presence: { status: 'unknown', since: 0, activities: [], afk: false },
      compress: false,
      client_state: { guild_versions: {} },
    })
    expect(payload).not.toHaveProperty('intents')
  })
})
