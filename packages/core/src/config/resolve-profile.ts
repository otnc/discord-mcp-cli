import { createSecret } from '../secret'
import type { Profile, SecretSource } from './config-schema'
import { parseWebhookUrl } from './parse-webhook-url'

const readSecret = (source: SecretSource, env: NodeJS.ProcessEnv) => {
  switch (source.from) {
    case 'inline':
      return source.value
    case 'env': {
      const value = env[source.name]
      if (!value) throw new Error(`Environment variable ${source.name} is not set`)
      return value
    }
  }
}

/**
 * Turns a validated profile into the credentials a client needs, reading
 * environment variables where the profile names one. Credentials come back
 * wrapped as secrets, so they print as `[redacted]`.
 *
 * Throws when a named environment variable is unset or empty, or when a
 * webhook URL is malformed.
 *
 * @example
 * const profile = resolveProfile(config.profiles['bot-main'], process.env)
 * if (profile.type === 'bot') profile.token.reveal()
 */
export const resolveProfile = (profile: Profile, env: NodeJS.ProcessEnv) => {
  switch (profile.type) {
    case 'bot':
      return {
        type: profile.type,
        token: createSecret(readSecret(profile.token, env)),
        apiVersion: profile.apiVersion,
        gatewayVersion: profile.gatewayVersion,
      }
    case 'user':
      return {
        type: profile.type,
        token: createSecret(readSecret(profile.token, env)),
        apiVersion: profile.apiVersion,
        gatewayVersion: profile.gatewayVersion,
      }
    case 'webhook':
      return { type: profile.type, ...parseWebhookUrl(readSecret(profile.url, env)) }
    case 'oauth':
      return {
        type: profile.type,
        token: createSecret(readSecret(profile.token, env)),
        apiVersion: profile.apiVersion,
      }
  }
}

export type ResolvedProfile = ReturnType<typeof resolveProfile>
