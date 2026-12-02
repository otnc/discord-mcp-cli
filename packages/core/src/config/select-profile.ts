import { type Config, type Profile, ProfileSchema } from './config-schema'

export type ProfileSelection = {
  /** A token given directly, such as with `--token`. */
  token?: string
  /** The name of an environment variable that holds the token, such as with `--token-env`. */
  tokenEnv?: string
  /** What `token` or `tokenEnv` holds: a bot or user token, or a webhook URL. */
  tokenType?: 'bot' | 'user' | 'webhook'
  /** A profile name from the config, such as with `--profile`. */
  profileName?: string
  /** Accepts the user token risk for this run, on top of the config setting. */
  acceptUserTokenRisk?: boolean
  config: Config | undefined
  env: NodeJS.ProcessEnv
}

const USER_TOKEN_RISK = [
  "Automating a user account breaks Discord's Terms of Service and can get the account banned.",
  'To use a user profile anyway, set "acceptUserTokenRisk": true in the config or pass --accept-user-token-risk.',
].join(' ')

const profileFromCredential = (
  tokenType: NonNullable<ProfileSelection['tokenType']>,
  credential: string | { env: string },
) =>
  ProfileSchema.parse(
    tokenType === 'webhook'
      ? { type: 'webhook', url: credential }
      : { type: tokenType, token: credential },
  )

const pickProfile = ({
  token,
  tokenEnv,
  tokenType = 'bot',
  profileName,
  config,
  env,
}: ProfileSelection) => {
  if (token !== undefined) {
    return { name: '--token', profile: profileFromCredential(tokenType, token) }
  }
  if (tokenEnv !== undefined) {
    return {
      name: `--token-env ${tokenEnv}`,
      profile: profileFromCredential(tokenType, { env: tokenEnv }),
    }
  }
  if (profileName !== undefined) {
    const profile = config?.profiles[profileName]
    if (!profile) throw new Error(`Profile ${profileName} is not in the config`)
    return { name: profileName, profile }
  }
  if (env.DISCORD_BOT_TOKEN) {
    return {
      name: 'DISCORD_BOT_TOKEN',
      profile: ProfileSchema.parse({ type: 'bot', token: { env: 'DISCORD_BOT_TOKEN' } }),
    }
  }
  if (config?.defaultProfile !== undefined) {
    return { name: config.defaultProfile, profile: config.profiles[config.defaultProfile] }
  }
  throw new Error(
    'No profile selected. Pass --profile, --token or --token-env, set DISCORD_BOT_TOKEN, or set defaultProfile in the config.',
  )
}

/**
 * Chooses the profile for a run, in this order: a direct token, a token
 * environment variable, a named config profile, `DISCORD_BOT_TOKEN`, and the
 * config's `defaultProfile`. A direct token is a bot token unless `tokenType`
 * says it is a user token or a webhook URL.
 *
 * Throws when nothing selects a profile, when a named profile is missing, or
 * when the chosen profile is a user profile and neither the config nor
 * `acceptUserTokenRisk` accepts the risk of automating a user account.
 *
 * @example
 * const { name, profile } = selectProfile({ profileName: 'bot-main', config, env: process.env })
 */
export const selectProfile = (selection: ProfileSelection) => {
  const selected: { name: string; profile: Profile } = pickProfile(selection)
  const riskAccepted = selection.acceptUserTokenRisk || selection.config?.acceptUserTokenRisk
  if (selected.profile.type === 'user' && !riskAccepted) {
    throw new Error(`Profile ${selected.name} uses a user token. ${USER_TOKEN_RISK}`)
  }
  return selected
}
