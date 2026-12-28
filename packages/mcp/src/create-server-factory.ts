import {
  allTools,
  type Config,
  createTargetGuard,
  selectProfile,
  type ToolContext,
} from '@djsk/discord-mcp-cli-core'
import packageJson from '../package.json' with { type: 'json' }
import { createDiscordMcpServer, type DiscordMcpServerOptions } from './create-discord-mcp-server'
import { createProfileClients, describeProfileError } from './create-profile-clients'
import { fixedArgumentsByTool } from './fixed-arguments'
import type { Settings } from './settings'
import { restTool } from './tools/rest-tool'
import { selectTools } from './tools/select-tools'

export type ServerFactoryOptions = {
  settings: Settings
  config: Config | undefined
  /** Where profiles read their tokens and webhook URLs. */
  env: NodeJS.ProcessEnv
  audit: DiscordMcpServerOptions['audit']
  /** Reports problems that do not stop the server, such as no usable profile yet. */
  warn: (message: string) => void
  /** What a profile's tools may use besides REST, such as its Gateway store. */
  toolContext: (profileName: string) => ToolContext
  /** Over HTTP, destructive calls are confirmed unless `DISCORD_MCP_CONFIRM` says otherwise. */
  transport: 'stdio' | 'http'
}

/**
 * Chooses the tools, profile clients and allowlist from the settings and
 * config, and returns a function that builds an MCP server over them. The
 * clients are shared by every server it builds, so each profile keeps one
 * rate limiter however many requests or sessions there are.
 */
export const createServerFactory = ({
  settings,
  config,
  env,
  audit,
  warn,
  toolContext,
  transport,
}: ServerFactoryOptions) => {
  const acceptUserTokenRisk = settings.DISCORD_MCP_ACCEPT_USER_TOKEN_RISK

  // Tools are chosen for the server profile's type. When no profile can be
  // selected yet, serve the bot tools so each call reports what is missing.
  const profileType = (() => {
    try {
      return selectProfile({
        profileName: settings.DISCORD_PROFILE,
        acceptUserTokenRisk,
        config,
        env,
      }).profile.type
    } catch (error) {
      warn(`${describeProfileError(error)} Tool calls will fail until this is fixed.`)
      return 'bot'
    }
  })()

  const tools = selectTools(allTools, restTool, {
    toolsets: settings.DISCORD_TOOLSETS,
    readOnly: settings.DISCORD_MCP_READ_ONLY,
    enableRest: settings.DISCORD_MCP_ENABLE_REST,
    profileType,
    tools: settings.DISCORD_MCP_TOOLS,
    disabledTools: settings.DISCORD_MCP_DISABLED_TOOLS,
  })
  for (const name of settings.DISCORD_MCP_TOOLS ?? []) {
    if (!tools.some((tool) => tool.name === name)) {
      warn(
        `DISCORD_MCP_TOOLS names ${name}, which the other settings leave out: its toolset is not enabled, it does not work with the server profile type, or read-only mode or DISCORD_MCP_DISABLED_TOOLS removes it.`,
      )
    }
  }
  const fixedArguments = fixedArgumentsByTool(tools, settings.DISCORD_MCP_FIXED_ARGUMENTS ?? {})
  for (const name of fixedArguments.unused) {
    warn(`DISCORD_MCP_FIXED_ARGUMENTS sets ${name}, which none of the exposed tools takes.`)
  }
  const clients = createProfileClients({
    config,
    env,
    defaultProfileName: settings.DISCORD_PROFILE,
    acceptUserTokenRisk,
    clientVersion: packageJson.version,
    allowedMentions: settings.DISCORD_MCP_ALLOWED_MENTIONS ?? config?.allowedMentions,
    allowedProfiles: settings.DISCORD_MCP_ALLOWED_PROFILES,
    warn,
    toolContext,
  })
  const guard = createTargetGuard({
    guilds: settings.DISCORD_MCP_ALLOWED_GUILDS ?? config?.allowedGuilds,
    channels: settings.DISCORD_MCP_ALLOWED_CHANNELS ?? config?.allowedChannels,
  })
  return (subject?: string) =>
    createDiscordMcpServer({
      version: packageJson.version,
      tools,
      clients,
      guard,
      audit,
      auditReads: settings.DISCORD_MCP_AUDIT_READS,
      confirm: {
        mode: settings.DISCORD_MCP_CONFIRM ?? (transport === 'http' ? 'elicit' : 'off'),
        writes: settings.DISCORD_MCP_CONFIRM_WRITES,
      },
      fixedArguments: fixedArguments.byTool,
      allowedProfiles: settings.DISCORD_MCP_ALLOWED_PROFILES,
      subject,
    })
}
