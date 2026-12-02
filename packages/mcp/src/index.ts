#!/usr/bin/env node
import { homedir } from 'node:os'
import {
  createAuditLog,
  defaultConfigPath,
  loadConfig,
  selectProfile,
} from '@djsk/discord-mcp-cli-core'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import packageJson from '../package.json' with { type: 'json' }
import { createDiscordMcpServer } from './create-discord-mcp-server'
import { createProfileClients } from './create-profile-clients'
import { createTargetGuard } from './create-target-guard'
import { parseSettings } from './settings'
import { allTools } from './tools/all-tools'
import { restTool } from './tools/rest-tool'
import { selectTools } from './tools/select-tools'

// stdout carries the MCP protocol, so everything for people goes to stderr.
const log = (message: string) => {
  process.stderr.write(`discord-mcp: ${message}\n`)
}

try {
  const settings = parseSettings(process.env)
  const config = await loadConfig(
    defaultConfigPath({ env: process.env, platform: process.platform, homeDir: homedir() }),
  )
  const acceptUserTokenRisk = settings.DISCORD_MCP_ACCEPT_USER_TOKEN_RISK

  // Tools are chosen for the server profile's type. When no profile can be
  // selected yet, serve the bot tools so each call reports what is missing.
  const profileType = (() => {
    try {
      return selectProfile({
        profileName: settings.DISCORD_PROFILE,
        acceptUserTokenRisk,
        config,
        env: process.env,
      }).profile.type
    } catch (error) {
      log(`${(error as Error).message} Tool calls will fail until this is fixed.`)
      return 'bot'
    }
  })()

  const tools = selectTools(allTools, restTool, {
    toolsets: settings.DISCORD_TOOLSETS,
    readOnly: settings.DISCORD_MCP_READ_ONLY,
    enableRest: settings.DISCORD_MCP_ENABLE_REST,
    profileType,
  })
  const clients = createProfileClients({
    config,
    env: process.env,
    defaultProfileName: settings.DISCORD_PROFILE,
    acceptUserTokenRisk,
    clientVersion: packageJson.version,
  })
  const guard = createTargetGuard({
    guilds: settings.DISCORD_MCP_ALLOWED_GUILDS,
    channels: settings.DISCORD_MCP_ALLOWED_CHANNELS,
  })
  const auditPath = settings.DISCORD_MCP_AUDIT_LOG
  const auditLog = auditPath === undefined ? undefined : createAuditLog(auditPath)
  // A failed audit write must not hide the result of a Discord call that already happened.
  const audit = auditLog && {
    record: (entry: Record<string, unknown>) =>
      auditLog
        .record(entry)
        .catch((error: Error) => log(`Could not write the audit log: ${error.message}`)),
  }
  serveStdio(() =>
    createDiscordMcpServer({ version: packageJson.version, tools, clients, guard, audit }),
  )
} catch (error) {
  log(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
