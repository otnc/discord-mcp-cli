import {
  createGatewayClient,
  DEFAULT_BOT_INTENTS,
  identifyPayload,
} from '@djsk/discord-mcp-cli-core'
import type { ParsedArgs } from 'citty'
import { z } from 'zod'
import { connect, type loadCliConfig } from './connect'
import type { connectionArgs } from './connection-args'
import type { gatewayArgs } from './gateway-args'

const GATEWAY_URL = 'wss://gateway.discord.gg'

const IntentsSchema = z
  .string()
  .regex(/^\d+$/, 'Expected --intents to be a non-negative integer')
  .transform(Number)

/**
 * Selects the profile and builds a Gateway client for it, not yet opened. A
 * bot identifies with `--intents` or the default ones; a user identifies like
 * the web client, with the super properties its REST headers carry.
 */
export const openGateway = async (
  args: ParsedArgs<typeof connectionArgs & typeof gatewayArgs>,
  config: Awaited<ReturnType<typeof loadCliConfig>>['config'],
) => {
  const { profile, profileName, superProperties } = await connect(args, config)
  const { identify, version } = (() => {
    switch (profile.type) {
      case 'bot': {
        const payload = identifyPayload({
          type: 'bot',
          token: profile.token,
          intents:
            args.intents === undefined ? DEFAULT_BOT_INTENTS : IntentsSchema.parse(args.intents),
          os: process.platform,
        })
        return { identify: () => payload, version: profile.gatewayVersion }
      }
      case 'user':
        if (superProperties === undefined) throw new Error('A user profile has super properties')
        return {
          identify: () =>
            identifyPayload({
              type: 'user',
              token: profile.token,
              superProperties: superProperties(),
            }),
          version: profile.gatewayVersion,
        }
      case 'webhook':
      case 'oauth':
        throw new Error(
          `${profileName} is a ${profile.type} profile, which cannot connect to the Gateway. Use a bot or user profile.`,
        )
    }
  })()
  const gateway = createGatewayClient({ url: GATEWAY_URL, version, identify })
  return { gateway, profileName, profileType: profile.type }
}
