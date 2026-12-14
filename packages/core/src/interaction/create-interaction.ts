import { z } from 'zod'
import type { GatewayStoreReader } from '../gateway-store/create-gateway-store-reader'
import type { FileAttachment, RestClient } from '../rest/rest-client'

const DISCORD_EPOCH_MS = 1_420_070_400_000n
const OUTCOME_TIMEOUT_MS = 10_000
const POLL_INTERVAL_MS = 250

const nonce = z.string().nullish()
const OutcomeEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('INTERACTION_SUCCESS'),
    data: z.looseObject({ id: z.string(), nonce }),
  }),
  z.object({
    type: z.literal('INTERACTION_FAILURE'),
    data: z.looseObject({ id: z.string(), nonce, reason_code: z.int().optional() }),
  }),
  z.object({
    type: z.literal('INTERACTION_MODAL_CREATE'),
    data: z.looseObject({
      id: z.string(),
      custom_id: z.string(),
      title: z.string(),
      application: z.looseObject({ id: z.string() }),
      components: z.array(z.unknown()),
      nonce,
    }),
  }),
  z.object({
    type: z.literal('APPLICATION_COMMAND_AUTOCOMPLETE_RESPONSE'),
    data: z.looseObject({ choices: z.array(z.unknown()), nonce }),
  }),
])
const OUTCOME_EVENTS = OutcomeEventSchema.options.map((option) => option.shape.type.value)

export type InteractionOptions = {
  /** 2 runs an application command, 3 uses a component, 4 asks for autocomplete, 5 submits a modal. */
  type: 2 | 3 | 4 | 5
  applicationId: string
  guildId: string | undefined
  channelId: string
  messageId?: string
  messageFlags?: number
  data: Record<string, unknown>
  /** Files for attachment options, matched by index to `data.attachments`; sent as a multipart body. */
  files?: readonly FileAttachment[]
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
  const sentNonce = String((BigInt(Date.now()) - DISCORD_EPOCH_MS) << 22n)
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
      nonce: sentNonce,
      data: options.data,
    },
    files: options.files,
  })
  const deadline = Date.now() + OUTCOME_TIMEOUT_MS
  for (;;) {
    const answers = store
      .events({ types: OUTCOME_EVENTS, after: cursor, limit: 100 })
      .events.map((event) => OutcomeEventSchema.parse(event))
      .filter((event) => event.data.nonce === sentNonce)
    const find = <Type extends (typeof OUTCOME_EVENTS)[number]>(type: Type) =>
      answers.find((event): event is Extract<typeof event, { type: Type }> => event.type === type)
    const choices = find('APPLICATION_COMMAND_AUTOCOMPLETE_RESPONSE')
    if (choices) return { outcome: 'succeeded', choices: choices.data.choices }
    const failure = find('INTERACTION_FAILURE')
    if (failure) {
      return {
        outcome: 'failed',
        interaction_id: failure.data.id,
        reason_code: failure.data.reason_code,
      }
    }
    const modalEvent = find('INTERACTION_MODAL_CREATE')
    const modal = modalEvent && {
      id: modalEvent.data.id,
      custom_id: modalEvent.data.custom_id,
      title: modalEvent.data.title,
      application_id: modalEvent.data.application.id,
      components: modalEvent.data.components,
    }
    // Opening a modal is the bot's answer, so it counts as success on its own.
    const success = find('INTERACTION_SUCCESS')
    if (success || modal) {
      return {
        outcome: 'succeeded',
        interaction_id: success?.data.id ?? modal?.id,
        ...(modal && { modal }),
      }
    }
    if (Date.now() >= deadline) return { outcome: 'unknown' }
    await sleep(POLL_INTERVAL_MS)
  }
}
