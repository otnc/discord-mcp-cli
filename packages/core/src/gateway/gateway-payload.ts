import { z } from 'zod'

/** The envelope of every payload the Gateway sends. */
export const GatewayPayloadSchema = z.object({
  op: z.number().int(),
  d: z.unknown(),
  s: z.number().int().nullish(),
  t: z.string().nullish(),
})

export const HelloSchema = z.object({ heartbeat_interval: z.number().positive() })

export const ReadySchema = z.object({
  session_id: z.string().min(1),
  resume_gateway_url: z.string().min(1),
  user: z.object({ id: z.string() }),
})

/** An event the Gateway dispatched, such as `MESSAGE_CREATE`, with its sequence number. */
export type GatewayDispatch = { t: string; s: number; d: unknown }
