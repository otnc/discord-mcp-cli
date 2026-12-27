import { z } from 'zod'
import type { RequestOptions, RestClient } from './rest-client'

/** What a message may ping, as Discord's `allowed_mentions.parse` names it. */
export const MENTION_TYPES = ['users', 'roles', 'everyone'] as const
export type MentionType = (typeof MENTION_TYPES)[number]

const AllowedMentionsSchema = z.looseObject({
  parse: z.array(z.string()).optional(),
  users: z.array(z.string()).optional(),
  roles: z.array(z.string()).optional(),
  replied_user: z.boolean().optional(),
})
const ObjectBodySchema = z.looseObject({})
const ThreadBodySchema = z.looseObject({ message: ObjectBodySchema.optional() })
const InteractionCallbackSchema = z.looseObject({
  type: z.number(),
  data: ObjectBodySchema.optional(),
})

const CHANNEL_MESSAGE_WITH_SOURCE = 4
const UPDATE_MESSAGE = 7

/** Message routes, as sent: webhook profiles send paths relative to the webhook URL. */
const MESSAGE_ROUTES = [
  /^POST \/channels\/\d+\/messages$/,
  /^PATCH \/channels\/\d+\/messages\/\d+$/,
  /^POST \/webhooks\/\d+\/[^/]+$/,
  /^PATCH \/webhooks\/\d+\/[^/]+\/messages\/[^/]+$/,
  /^POST $/,
  /^PATCH \/messages\/[^/]+$/,
  /^POST \/lobbies\/\d+\/messages$/,
]
const THREAD_ROUTE = /^POST \/channels\/\d+\/threads$/
const INTERACTION_CALLBACK_ROUTE = /^POST \/interactions\/\d+\/[^/]+\/callback$/
/**
 * Slack- and GitHub-compatible webhook routes, as sent: webhook profiles send
 * paths relative to the webhook URL. These payloads have no documented
 * `allowed_mentions`, so a mention limit cannot be applied to them.
 */
const COMPAT_WEBHOOK_ROUTES = [
  /^POST \/(?:slack|github)$/,
  /^POST \/webhooks\/\d+\/[^/]+\/(?:slack|github)$/,
]

/** Undoes the ways a raw request can spell a path that would hide a message route. */
const messagePath = (path: string) => decodeURIComponent(path.split('?')[0]).replace(/\/+$/, '')

const limitAllowedMentions = (current: unknown, allowed: ReadonlySet<MentionType>) => {
  const parsed = AllowedMentionsSchema.safeParse(current)
  if (current === undefined || !parsed.success) {
    // Discord pings the author of a replied message unless told otherwise, so keep that when users may be pinged.
    return {
      parse: MENTION_TYPES.filter((type) => allowed.has(type)),
      replied_user: allowed.has('users'),
    }
  }
  const { parse, users, roles, replied_user, ...rest } = parsed.data
  return {
    ...rest,
    parse: parse?.filter((type) => allowed.has(type as MentionType)),
    users: allowed.has('users') ? users : undefined,
    roles: allowed.has('roles') ? roles : undefined,
    replied_user: allowed.has('users') ? replied_user : false,
  }
}

const limitMessage = (message: Record<string, unknown>, allowed: ReadonlySet<MentionType>) => ({
  ...message,
  allowed_mentions: limitAllowedMentions(message.allowed_mentions, allowed),
})

const limitBody = (route: string, body: unknown, allowed: ReadonlySet<MentionType>) => {
  if (MESSAGE_ROUTES.some((pattern) => pattern.test(route))) {
    const message = ObjectBodySchema.safeParse(body)
    return message.success ? limitMessage(message.data, allowed) : body
  }
  if (THREAD_ROUTE.test(route)) {
    const thread = ThreadBodySchema.safeParse(body)
    if (!thread.success || thread.data.message === undefined) return body
    return { ...thread.data, message: limitMessage(thread.data.message, allowed) }
  }
  if (INTERACTION_CALLBACK_ROUTE.test(route)) {
    const callback = InteractionCallbackSchema.safeParse(body)
    if (
      !callback.success ||
      callback.data.data === undefined ||
      (callback.data.type !== CHANNEL_MESSAGE_WITH_SOURCE && callback.data.type !== UPDATE_MESSAGE)
    ) {
      return body
    }
    return { ...callback.data, data: limitMessage(callback.data.data, allowed) }
  }
  return body
}

/**
 * Wraps a REST client so that the messages it sends or edits can ping only
 * the `allowed` mention types: channel, webhook and lobby messages, the first
 * message of a forum post and message responses to interactions. A message
 * without `allowed_mentions` gets one that parses the allowed types; one with
 * it keeps only what the allowed types cover. Replying pings the author of
 * the replied message only when `users` is allowed. Slack- and
 * GitHub-compatible webhook messages cannot carry `allowed_mentions`, so
 * while any mention type is disallowed they are refused instead of being
 * sent unlimited. Other requests pass as they are.
 *
 * @example
 * const rest = limitMentions(createRestClient(options), new Set(['users']))
 * // Sent with allowed_mentions: { parse: ['users'], replied_user: true }, so @everyone pings nobody.
 * await rest.request('POST', `/channels/${channelId}/messages`, { body: { content: '@everyone' } })
 */
export const limitMentions = (rest: RestClient, allowed: ReadonlySet<MentionType>) => ({
  request: (method: string, path: string, options?: RequestOptions) => {
    if (options?.body === undefined) return rest.request(method, path, options)
    const route = `${method} ${messagePath(path)}`
    if (
      allowed.size < MENTION_TYPES.length &&
      COMPAT_WEBHOOK_ROUTES.some((pattern) => pattern.test(route))
    ) {
      throw new Error(
        'Slack- and GitHub-compatible webhook messages cannot be limited by allowed mentions, ' +
          'so they are refused while mention limits are set. ' +
          'Send the message through a normal webhook or channel route instead.',
      )
    }
    return rest.request(method, path, { ...options, body: limitBody(route, options.body, allowed) })
  },
})
