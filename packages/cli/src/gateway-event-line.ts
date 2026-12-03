import type { GatewayDispatch } from '@djsk/discord-mcp-cli-core'
import { z } from 'zod'

const ReadySchema = z.object({ session_id: z.string(), user: z.object({ id: z.string() }) })

/**
 * Writes a dispatched event as one JSON line, `{"t":...,"s":...,"d":...}`.
 * READY is cut down to the session and user IDs: a user session's READY holds
 * tokens such as analytics_token, and the account's email and phone number.
 *
 * @example
 * gatewayEventLine({ t: 'MESSAGE_CREATE', s: 2, d: { id: '1' } })
 * // => '{"t":"MESSAGE_CREATE","s":2,"d":{"id":"1"}}\n'
 */
export const gatewayEventLine = ({ t, s, d }: GatewayDispatch) => {
  const data =
    t === 'READY'
      ? (({ session_id, user }) => ({ session_id, user_id: user.id }))(ReadySchema.parse(d))
      : d
  return `${JSON.stringify({ t, s, d: data })}\n`
}
