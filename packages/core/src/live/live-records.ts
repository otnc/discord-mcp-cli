import { z } from 'zod'
import type { DiscordTool, ProfileType } from '../tools/define-tool'
import { routePattern } from '../tools/route-pattern'

/** docs/live-verified.json: the routes a tool sent to the live API and Discord answered with 2xx. */
export const LiveRecordsSchema = z.strictObject({
  $comment: z.string().optional(),
  routes: z.record(
    z.string(),
    z.strictObject({
      tool: z.string(),
      profile: z.enum(['bot', 'user', 'webhook', 'oauth']),
      verified: z.iso.date(),
    }),
  ),
})

export type LiveRecords = z.infer<typeof LiveRecordsSchema>

/** A request the live run sent, as its `fetch` saw it. */
export type SentRequest = { method: string; url: string; status: number }

// Bot and user requests go to /api/v{n}, webhook requests to the unversioned /api.
const API_PREFIX = /^\/api(?:\/v\d+)?(?=\/)/

/**
 * The routes `tool` declares that one of `sent` matched with a 2xx answer.
 *
 * @example
 * verifiedRoutes(getMessageTool, [
 *   { method: 'GET', url: 'https://discord.com/api/v10/channels/1/messages/2', status: 200 },
 * ])
 * // => ['GET /channels/{channel_id}/messages/{message_id}']
 */
export const verifiedRoutes = (tool: Pick<DiscordTool, 'routes'>, sent: readonly SentRequest[]) => {
  const answered = sent
    .filter(({ status }) => status >= 200 && status < 300)
    .map(({ method, url }) => `${method} ${new URL(url).pathname.replace(API_PREFIX, '')}`)
  return tool.routes.filter((route) => {
    const pattern = routePattern(route)
    return answered.some((request) => pattern.test(request))
  })
}

/**
 * Returns `records` with each route set to this run's tool, profile and date,
 * keeping routes this run did not reach. Routes are sorted, so the file
 * changes only where a route changes.
 */
export const recordVerified = (
  records: LiveRecords,
  verified: readonly { route: string; tool: string; profile: ProfileType }[],
  date: string,
): LiveRecords => {
  const routes = { ...records.routes }
  for (const { route, tool, profile } of verified) routes[route] = { tool, profile, verified: date }
  return {
    $comment: records.$comment,
    routes: Object.fromEntries(
      Object.entries(routes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  }
}
