import type { ResolvedProfile } from '../config/resolve-profile'
import { restBaseUrl } from '../rest-base-url'
import { createRestClient, type RestClientOptions } from './rest-client'

export type ProfileRestClientOptions = Omit<RestClientOptions, 'baseUrl' | 'headers'> & {
  /** Version of the calling package, reported in the bot `User-Agent`. */
  clientVersion: string
}

/**
 * Creates a REST client authenticated as the given profile.
 *
 * - bot: `Authorization: Bot <token>` against `/api/v{apiVersion}`
 * - user: `Authorization: <token>` against `/api/v{apiVersion}`
 * - webhook: no `Authorization`; paths are relative to the unversioned
 *   `/api/webhooks/{id}/{token}`, so `''` executes the webhook
 *
 * @example
 * const rest = createProfileRestClient(resolveProfile(profile, process.env), { clientVersion: '1.0.0' })
 * await rest.request('GET', '/users/@me')
 */
export const createProfileRestClient = (
  profile: ResolvedProfile,
  { clientVersion, ...options }: ProfileRestClientOptions,
) => {
  const botUserAgent = `DiscordBot (https://github.com/otnc/discord-mcp-cli, ${clientVersion})`
  switch (profile.type) {
    case 'bot':
      return createRestClient({
        ...options,
        baseUrl: restBaseUrl(profile.apiVersion),
        headers: { Authorization: `Bot ${profile.token.reveal()}`, 'User-Agent': botUserAgent },
      })
    case 'user':
      return createRestClient({
        ...options,
        baseUrl: restBaseUrl(profile.apiVersion),
        headers: { Authorization: profile.token.reveal() },
      })
    case 'webhook':
      return createRestClient({
        ...options,
        baseUrl: `https://discord.com/api/webhooks/${profile.id}/${profile.token.reveal()}`,
        headers: { 'User-Agent': botUserAgent },
      })
  }
}
