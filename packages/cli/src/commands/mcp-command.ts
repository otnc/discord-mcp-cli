import { resolve } from 'node:path'
import { type ArgsDef, defineCommand } from 'citty'
import { defineCliCommand } from '../define-cli-command'
import {
  defaultShell,
  MCP_CLIENTS,
  type McpClient,
  renderMcpClientConfig,
  SHELLS,
} from '../render-mcp-client-config'

const CONFIG_LOCATIONS: Record<McpClient, string> = {
  'claude-code': 'Run this command in your shell. Pass --shell if it is not the one shown above.',
  'claude-desktop': 'Merge this into claude_desktop_config.json.',
  cursor: 'Merge this into ~/.cursor/mcp.json, or .cursor/mcp.json in a project.',
  vscode: 'Merge this into .vscode/mcp.json in a workspace.',
  codex: 'Add this to ~/.codex/config.toml.',
}

const printConfigArgs = {
  client: {
    type: 'enum',
    options: [...MCP_CLIENTS],
    required: true,
    description: 'MCP client to print the config for',
  },
  shell: {
    type: 'enum',
    options: [...SHELLS],
    description:
      'Shell to quote the claude-code command for (default: powershell on Windows unless SHELL is set, otherwise posix)',
  },
  profile: {
    type: 'string',
    alias: 'p',
    valueHint: 'name',
    description: 'Config profile the server uses',
  },
  config: { type: 'string', valueHint: 'path', description: 'Config file the server reads' },
  toolsets: {
    type: 'string',
    valueHint: 'names',
    description: 'Comma-separated toolsets, or all (default: default)',
  },
  'read-only': { type: 'boolean', description: 'Expose only tools that change nothing' },
  'enable-rest': { type: 'boolean', description: 'Expose discord_rest, which sends any request' },
  'allowed-guilds': {
    type: 'string',
    valueHint: 'ids',
    description: 'Comma-separated guild IDs tools may act on',
  },
  'allowed-channels': {
    type: 'string',
    valueHint: 'ids',
    description: 'Comma-separated channel IDs tools may act on',
  },
  'audit-log': {
    type: 'string',
    valueHint: 'path',
    description: 'File that records write tool calls',
  },
  'audit-reads': { type: 'boolean', description: 'Record read tool calls in the audit log too' },
  'accept-user-token-risk': {
    type: 'boolean',
    description:
      "Allow user profiles. Automating a user account breaks Discord's Terms of Service and can get it banned",
  },
} as const satisfies ArgsDef

const printConfigCommand = defineCliCommand({
  meta: {
    name: 'print-config',
    description:
      'Print the config that starts the discord-mcp server for an MCP client. Tokens are never printed; the server reads them from the config file or environment.',
  },
  args: printConfigArgs,
  run: async (args) => {
    const settings: Record<string, string | undefined> = {
      DISCORD_PROFILE: args.profile,
      // The client starts the server from its own directory, so relative paths would break.
      DISCORD_MCP_CLI_CONFIG: args.config === undefined ? undefined : resolve(args.config),
      DISCORD_TOOLSETS: args.toolsets,
      DISCORD_MCP_READ_ONLY: args['read-only'] ? '1' : undefined,
      DISCORD_MCP_ENABLE_REST: args['enable-rest'] ? '1' : undefined,
      DISCORD_MCP_ALLOWED_GUILDS: args['allowed-guilds'],
      DISCORD_MCP_ALLOWED_CHANNELS: args['allowed-channels'],
      DISCORD_MCP_AUDIT_LOG:
        args['audit-log'] === undefined ? undefined : resolve(args['audit-log']),
      DISCORD_MCP_AUDIT_READS: args['audit-reads'] ? '1' : undefined,
      DISCORD_MCP_ACCEPT_USER_TOKEN_RISK: args['accept-user-token-risk'] ? '1' : undefined,
    }
    const env = Object.fromEntries(
      Object.entries(settings).filter((entry): entry is [string, string] => entry[1] !== undefined),
    )
    // citty does not enforce `required` on enum options, so a missing --client arrives here.
    const client = MCP_CLIENTS.find((name) => name === args.client)
    if (client === undefined) throw new Error(`Give --client, one of ${MCP_CLIENTS.join(', ')}.`)
    const shell =
      args.shell === undefined
        ? defaultShell(process.platform, process.env)
        : SHELLS.find((name) => name === args.shell)
    if (shell === undefined) throw new Error(`Give --shell as one of ${SHELLS.join(', ')}.`)
    process.stdout.write(renderMcpClientConfig(client, env, { platform: process.platform, shell }))
    process.stderr.write(`${CONFIG_LOCATIONS[client]}\n`)
  },
})

export const mcpCommand = defineCommand({
  meta: { name: 'mcp', description: 'Set up the discord-mcp server in an MCP client' },
  subCommands: { 'print-config': printConfigCommand },
})
