import { homedir } from 'node:os'
import {
  createMfaVerifier,
  createProfileRestClient,
  defaultConfigPath,
  loadConfig,
  type MfaRequiredError,
  resolveProfile,
  selectProfile,
} from '@djsk/discord-mcp-cli-core'
import type { ParsedArgs } from 'citty'
import packageJson from '../package.json' with { type: 'json' }
import { askHidden } from './ask'
import type { connectionArgs } from './connection-args'

type ConnectionArgs = ParsedArgs<typeof connectionArgs>

const askMfaCode = async (required: MfaRequiredError) => {
  if (!process.stdin.isTTY || !process.stderr.isTTY) throw required
  return askHidden(
    `${required.route} needs multi-factor authentication. Code from your authenticator app, or a backup code`,
    (answer) => {
      if (answer === '') throw new Error('Enter a code.')
      return answer
    },
  )
}

/**
 * Loads the config file named by `--config`, or the default one. A missing
 * default file means no config; a missing file named by `--config` is an error.
 */
export const loadCliConfig = async (args: ConnectionArgs) => {
  const configPath =
    args.config ??
    defaultConfigPath({ env: process.env, platform: process.platform, homeDir: homedir() })
  const config = await loadConfig(configPath)
  if (args.config !== undefined && config === undefined) {
    throw new Error(`Config file ${configPath} does not exist`)
  }
  return { configPath, config }
}

/**
 * Selects the profile from the options, the environment and the config, and
 * creates a REST client for it, which limits mentions as `allowedMentions` in the config says.
 * When Discord asks for MFA, the client asks for a code on the terminal and retries the request;
 * without a terminal, the request fails.
 * Lookup warnings go to stderr.
 * The resolved profile and a user profile's client headers come back too, so the Gateway can connect and identify the same way.
 */
export const connect = async (
  args: ConnectionArgs,
  config: Awaited<ReturnType<typeof loadCliConfig>>['config'],
) => {
  const { name, profile } = selectProfile({
    token: args.token,
    tokenEnv: args['token-env'],
    tokenType: args['token-type'],
    profileName: args.profile,
    acceptUserTokenRisk: args['accept-user-token-risk'],
    config,
    env: process.env,
  })
  const resolved = resolveProfile(profile, process.env)
  const { rest, warnings, userClientHeaders } = await createProfileRestClient(resolved, {
    clientVersion: packageJson.version,
    allowedMentions: config?.allowedMentions,
  })
  for (const warning of warnings) process.stderr.write(`discord-cli: ${warning}\n`)
  return {
    rest: createMfaVerifier(rest).withVerification(askMfaCode),
    profileName: name,
    profileType: profile.type,
    profile: resolved,
    userClientHeaders,
  }
}
