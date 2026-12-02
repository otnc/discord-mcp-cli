import {
  type Config,
  createProfileRestClient,
  resolveProfile,
  selectProfile,
} from '@djsk/discord-mcp-cli-core'

export type ProfileClientsOptions = {
  config: Config | undefined
  env: NodeJS.ProcessEnv
  /** Profile used when a tool call names none. */
  defaultProfileName: string | undefined
  acceptUserTokenRisk: boolean
  clientVersion: string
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
}: ProfileClientsOptions) => {
  const clients = new Map<string, ReturnType<typeof connect>>()

  const connect = async (profileName: string | undefined) => {
    const { name, profile } = selectProfile({ profileName, acceptUserTokenRisk, config, env })
    const { rest, warnings } = await createProfileRestClient(resolveProfile(profile, env), {
      clientVersion,
    })
    for (const warning of warnings) process.stderr.write(`discord-mcp: ${warning}\n`)
    return { name, profileType: profile.type, rest }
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
