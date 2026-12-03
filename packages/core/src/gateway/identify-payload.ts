import type { Secret } from '../secret'

// LAZY_USER_NOTES | NO_AFFINE_USER_IDS | VERSIONED_READ_STATES |
// VERSIONED_USER_GUILD_SETTINGS | USER_SETTINGS_PROTO: each one shrinks READY,
// whose fields this project does not read.
const USER_CAPABILITIES = 1 | 2 | 4 | 8 | 512

export type IdentifyOptions =
  | { type: 'bot'; token: Secret; intents: number; os: string }
  | {
      type: 'user'
      token: Secret
      /** The web client identity the profile's REST headers carry, as `resolveUserClientHeaders` returns it. */
      superProperties: Record<string, unknown>
    }

/**
 * Builds the `d` of an Identify. A bot names its intents and itself; a user
 * session sends what the web client does: its super properties, capabilities,
 * an unknown presence and empty client state.
 *
 * @example
 * identifyPayload({ type: 'bot', token, intents: DEFAULT_BOT_INTENTS, os: process.platform })
 * // => { token: '...', intents: 46593, properties: { os: 'linux', browser: 'discord-mcp-cli', device: 'discord-mcp-cli' } }
 */
export const identifyPayload = (options: IdentifyOptions) => {
  switch (options.type) {
    case 'bot':
      return {
        token: options.token.reveal(),
        intents: options.intents,
        properties: { os: options.os, browser: 'discord-mcp-cli', device: 'discord-mcp-cli' },
      }
    case 'user':
      return {
        token: options.token.reveal(),
        capabilities: USER_CAPABILITIES,
        properties: options.superProperties,
        presence: { status: 'unknown', since: 0, activities: [], afk: false },
        compress: false,
        client_state: { guild_versions: {} },
      }
  }
}

export type IdentifyPayload = ReturnType<typeof identifyPayload>
