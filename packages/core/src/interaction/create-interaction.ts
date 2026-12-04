import { z } from 'zod'
import type { GatewayStoreReader } from '../gateway-store/create-gateway-store-reader'
import type { RestClient } from '../rest/rest-client'

const DISCORD_EPOCH_MS = 1_420_070_400_000n
const OUTCOME_TIMEOUT_MS = 10_000
const POLL_INTERVAL_MS = 250

const OutcomeSchema = z.object({
  id: z.string(),
  nonce: z.string().nullish(),
  reason_code: z.int().optional(),
})

export type InteractionOptions = {
  /** 2 for an application command, 3 for a message component. */
  type: 2 | 3
  applicationId: string
  guildId: string | undefined
  channelId: string
  messageId?: string
  messageFlags?: number
  data: Record<string, unknown>
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Sends an interaction as the web client does, naming the Gateway session the
 * daemon holds, then waits up to 10 seconds for the daemon to store whether
 * it succeeded. `outcome` is `unknown` when the daemon saw no answer in time;
 * the bot may still answer later, which `discord_inbox_events` then shows.
 *
 * Throws unless the daemon is connected, since Discord ties interactions to
 * a live Gateway session.
 *
 * @example
 * await createInteraction(rest, store, {
 *   type: 3, applicationId, guildId, channelId, messageId,
 *   data: { component_type: 2, custom_id: 'confirm' },
 * })
 * // => { outcome: 'succeeded', interaction_id: '1234...' }
 */
export const createInteraction = async (
  rest: RestClient,
  store: GatewayStoreReader,
  options: InteractionOptions,
) => {
  const { session_id: sessionId, status } = store.session(new Date())
  if (sessionId === undefined) {
    throw new Error(
      'The Gateway daemon has not connected for this profile yet. Start discord-cli gateway and wait for it to connect.',
    )
  }
  if (status !== 'connected') {
    throw new Error(
      `The Gateway daemon is ${status}, and Discord only accepts interactions on a connected session. Run discord-cli gateway for this profile and wait for it to connect.`,
    )
  }
  // The client sends a snowflake of the current time, which Discord echoes in the outcome events.
  const nonce = String((BigInt(Date.now()) - DISCORD_EPOCH_MS) << 22n)
  const { cursor } = store.events({ limit: 1 })
  await rest.request('POST', '/interactions', {
    body: {
      type: options.type,
      application_id: options.applicationId,
      guild_id: options.guildId,
      channel_id: options.channelId,
      message_id: options.messageId,
      message_flags: options.messageFlags,
      session_id: sessionId,
      nonce,
      data: options.data,
    },
  })
  const deadline = Date.now() + OUTCOME_TIMEOUT_MS
  for (;;) {
    const outcome = store
      .events({ types: ['INTERACTION_SUCCESS', 'INTERACTION_FAILURE'], after: cursor, limit: 100 })
      .events.map(({ type, data }) => ({ type, ...OutcomeSchema.parse(data) }))
      .find((event) => event.nonce === nonce)
    if (outcome?.type === 'INTERACTION_SUCCESS') {
      return { outcome: 'succeeded', interaction_id: outcome.id }
    }
    if (outcome) {
      return { outcome: 'failed', interaction_id: outcome.id, reason_code: outcome.reason_code }
    }
    if (Date.now() >= deadline) return { outcome: 'unknown' }
    await sleep(POLL_INTERVAL_MS)
  }
}
