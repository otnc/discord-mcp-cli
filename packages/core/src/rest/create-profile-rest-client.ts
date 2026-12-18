import type { ResolvedProfile } from '../config/resolve-profile'
import { restBaseUrl } from '../rest-base-url'
import { resolveUserClientHeaders } from '../user-client/resolve-user-client-headers'
import { limitMentions, type MentionType } from './limit-mentions'
import { createRestClient, type RestClientOptions } from './rest-client'

export type ProfileRestClientOptions = Omit<RestClientOptions, 'baseUrl' | 'headers'> & {
  /** Version of the calling package, reported in the bot `User-Agent`. */
  clientVersion: string
  /** Mention types that messages sent through the client may ping; undefined leaves messages as they are. */
  allowedMentions?: ReadonlySet<MentionType>
}

const createUnlimitedRestClient = async (
  profile: ResolvedProfile,
  { clientVersion, ...options }: Omit<ProfileRestClientOptions, 'allowedMentions'>,
) => {
  const botUserAgent = `DiscordBot (https://github.com/otnc/discord-mcp-cli, ${clientVersion})`
  switch (profile.type) {
    case 'bot': {
      const rest = createRestClient({
        ...options,
        baseUrl: restBaseUrl(profile.apiVersion),
        headers: () => ({
          Authorization: `Bot ${profile.token.reveal()}`,
          'User-Agent': botUserAgent,
        }),
      })
      return { rest, warnings: [], userClientHeaders: undefined }
    }
    case 'user': {
      const { userClientHeaders, warnings } = await resolveUserClientHeaders(
        options.fetch ?? globalThis.fetch,
      )
      const rest = createRestClient({
        ...options,
        baseUrl: restBaseUrl(profile.apiVersion),
        headers: async () => ({
          ...(await userClientHeaders()).headers,
          Authorization: profile.token.reveal(),
        }),
      })
      return { rest, warnings, userClientHeaders }
    }
    case 'oauth': {
      const rest = createRestClient({
        ...options,
        baseUrl: restBaseUrl(profile.apiVersion),
        headers: () => ({
          Authorization: `Bearer ${profile.token.reveal()}`,
          'User-Agent': botUserAgent,
        }),
      })
      return { rest, warnings: [], userClientHeaders: undefined }
    }
    case 'webhook': {
      const rest = createRestClient({
        ...options,
        baseUrl: `https://discord.com/api/webhooks/${profile.id}/${profile.token.reveal()}`,
        headers: () => ({ 'User-Agent': botUserAgent }),
      })
      return { rest, warnings: [], userClientHeaders: undefined }
    }
  }
}

/**
 * Creates a REST client authenticated as the given profile.
 *
 * - bot: `Authorization: Bot <token>` against `/api/v{apiVersion}`
 * - user: `Authorization: <token>` against `/api/v{apiVersion}`, plus the web
 *   client headers, after looking up the current client build number and
 *   Chrome version (see `resolveUserClientHeaders`)
 * - oauth: `Authorization: Bearer <access token>` against `/api/v{apiVersion}`
 * - webhook: no `Authorization`; paths are relative to the unversioned
 *   `/api/webhooks/{id}/{token}`, so `''` executes the webhook
 *
 * With `allowedMentions`, messages sent through the client ping only those
 * mention types (see `limitMentions`).
 *
 * `warnings` lists lookups that failed for a user profile; the client still
 * works, with fallback values. `userClientHeaders` gives the web client
 * identity a user profile's headers carry at the moment, for the Gateway
 * handshake and Identify to send the same.
 *
 * @example
 * const { rest, warnings } = await createProfileRestClient(profile, { clientVersion: '1.0.0' })
 * await rest.request('GET', '/users/@me')
 */
export const createProfileRestClient = async (
  profile: ResolvedProfile,
  { allowedMentions, ...options }: ProfileRestClientOptions,
) => {
  const created = await createUnlimitedRestClient(profile, options)
  if (allowedMentions === undefined) return created
  return { ...created, rest: limitMentions(created.rest, allowedMentions) }
}
