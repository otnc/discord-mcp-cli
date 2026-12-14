import {
  type Config,
  createProfileRestClient,
  type MentionType,
  NoProfileSelectedError,
  resolveProfile,
  selectProfile,
  type ToolContext,
  UserTokenRiskNotAcceptedError,
} from '@djsk/discord-mcp-cli-core'

/** Says how to fix a profile selection for the MCP server, which takes no command line options. */
export const describeProfileError = (error: unknown) => {
  if (error instanceof NoProfileSelectedError) {
    return `${error.message} Set DISCORD_PROFILE or DISCORD_BOT_TOKEN in the server environment, or defaultProfile in the config.`
  }
  if (error instanceof UserTokenRiskNotAcceptedError) {
    return `${error.message} To use it anyway, set "acceptUserTokenRisk": true in the config or DISCORD_MCP_ACCEPT_USER_TOKEN_RISK=1 in the server environment.`
  }
  return (error as Error).message
}

export type ProfileClientsOptions = {
  config: Config | undefined
  env: NodeJS.ProcessEnv
  /** Profile used when a tool call names none. */
  defaultProfileName: string | undefined
  acceptUserTokenRisk: boolean
  clientVersion: string
  /** Mention types that messages tools send may ping; undefined leaves them to Discord. */
  allowedMentions: ReadonlySet<MentionType> | undefined
  /** Reports lookups that failed while starting a user profile client. */
  warn: (message: string) => void
  /** What a profile's tools may use besides REST, such as its Gateway store. */
  toolContext: (profileName: string) => ToolContext
}

/**
 * Creates REST clients per profile on first use and reuses them, so each
 * profile keeps one rate limiter. A client that fails to start is forgotten,
 * so the next call can try again after the environment is fixed.
 */
export const createProfileClients = ({
  config,
  env,
  defaultProfileName,
  acceptUserTokenRisk,
  clientVersion,
  allowedMentions,
  warn,
  toolContext,
}: ProfileClientsOptions) => {
  const clients = new Map<string, ReturnType<typeof connect>>()

  const connect = async (profileName: string | undefined) => {
    const { name, profile } = (() => {
      try {
        return selectProfile({ profileName, acceptUserTokenRisk, config, env })
      } catch (error) {
        throw new Error(describeProfileError(error), { cause: error })
      }
    })()
    const { rest, warnings } = await createProfileRestClient(resolveProfile(profile, env), {
      clientVersion,
      allowedMentions,
    })
    for (const warning of warnings) warn(warning)
    return { name, profileType: profile.type, rest, context: toolContext(name) }
  }

  const get = (profileName = defaultProfileName) => {
    const key = profileName ?? ''
    const cached = clients.get(key)
    if (cached) return cached
    const created = connect(profileName)
    clients.set(key, created)
    void created.catch(() => clients.delete(key))
    return created
  }

  return { get }
}
