import type { ArgsDef } from 'citty'

/** Options of the commands that open a Gateway connection, on top of the connection options. */
export const gatewayArgs = {
  intents: {
    type: 'string',
    valueHint: 'number',
    description:
      'Gateway intents of a bot, as a number (default: 46593, guilds plus messages and reactions in guilds and DMs, with message content)',
  },
} as const satisfies ArgsDef
