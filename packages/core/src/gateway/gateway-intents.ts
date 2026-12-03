/** Gateway intent bits, as a bot sends them in its Identify. */
export const GATEWAY_INTENTS = {
  GUILDS: 1 << 0,
  GUILD_MESSAGES: 1 << 9,
  GUILD_MESSAGE_REACTIONS: 1 << 10,
  DIRECT_MESSAGES: 1 << 12,
  DIRECT_MESSAGE_REACTIONS: 1 << 13,
  MESSAGE_CONTENT: 1 << 15,
} as const

/**
 * What a bot receives unless told otherwise: guilds, and messages and
 * reactions in guilds and DMs with their content. Message content is a
 * privileged intent that must be switched on in the Developer Portal.
 */
export const DEFAULT_BOT_INTENTS =
  GATEWAY_INTENTS.GUILDS |
  GATEWAY_INTENTS.GUILD_MESSAGES |
  GATEWAY_INTENTS.GUILD_MESSAGE_REACTIONS |
  GATEWAY_INTENTS.DIRECT_MESSAGES |
  GATEWAY_INTENTS.DIRECT_MESSAGE_REACTIONS |
  GATEWAY_INTENTS.MESSAGE_CONTENT
