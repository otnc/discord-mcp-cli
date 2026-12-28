import { resolve } from 'node:path'
import type { ArgsDef, ParsedArgs } from 'citty'

/** Options that set up the discord-mcp server, shared by `serve` and `mcp print-config`. */
export const serverArgs = {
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
  tools: {
    type: 'string',
    valueHint: 'names',
    description: 'Comma-separated tool names to keep out of those the other options select',
  },
  'disabled-tools': {
    type: 'string',
    valueHint: 'names',
    description: 'Comma-separated tool names never to expose',
  },
  'read-only': { type: 'boolean', description: 'Expose only tools that change nothing' },
  'enable-rest': { type: 'boolean', description: 'Expose discord_rest, which sends any request' },
  'allowed-profiles': {
    type: 'string',
    valueHint: 'names',
    description:
      'Comma-separated config profiles a tool call may name; one name removes the profile argument',
  },
  'allowed-guilds': {
    type: 'string',
    valueHint: 'ids',
    description: 'Comma-separated guild IDs tools may act on',
  },
  'fixed-arguments': {
    type: 'string',
    valueHint: 'json',
    description:
      'JSON object of argument values the server sets and hides from the tools, such as {"guild_id":"…"}',
  },
  'allowed-channels': {
    type: 'string',
    valueHint: 'ids',
    description: 'Comma-separated channel IDs tools may act on',
  },
  'allowed-mentions': {
    type: 'string',
    valueHint: 'types',
    description:
      'Comma-separated mention types (users, roles, everyone) that messages may ping, or none',
  },
  confirm: {
    type: 'string',
    valueHint: 'off|elicit|flag',
    description:
      'How a person confirms destructive calls: elicit asks them, flag needs confirm: true (default: elicit over HTTP, off over stdio)',
  },
  'confirm-writes': {
    type: 'boolean',
    description: 'Confirm write calls too, not only destructive ones',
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

/**
 * Turns the server options into the environment variables discord-mcp reads.
 * Options left out are left out of the result, and paths become absolute.
 *
 * @example
 * serverEnvFromArgs({ toolsets: 'moderation', 'read-only': true })
 * // => { DISCORD_TOOLSETS: 'moderation', DISCORD_MCP_READ_ONLY: '1' }
 */
export const serverEnvFromArgs = (args: Partial<ParsedArgs<typeof serverArgs>>) => {
  const settings: Record<string, string | undefined> = {
    DISCORD_PROFILE: args.profile,
    // An MCP client starts the server from its own directory, so relative paths would break.
    DISCORD_MCP_CLI_CONFIG: args.config === undefined ? undefined : resolve(args.config),
    DISCORD_TOOLSETS: args.toolsets,
    DISCORD_MCP_TOOLS: args.tools,
    DISCORD_MCP_DISABLED_TOOLS: args['disabled-tools'],
    DISCORD_MCP_READ_ONLY: args['read-only'] ? '1' : undefined,
    DISCORD_MCP_ENABLE_REST: args['enable-rest'] ? '1' : undefined,
    DISCORD_MCP_ALLOWED_PROFILES: args['allowed-profiles'],
    DISCORD_MCP_ALLOWED_GUILDS: args['allowed-guilds'],
    DISCORD_MCP_ALLOWED_CHANNELS: args['allowed-channels'],
    DISCORD_MCP_FIXED_ARGUMENTS: args['fixed-arguments'],
    DISCORD_MCP_ALLOWED_MENTIONS: args['allowed-mentions'],
    DISCORD_MCP_CONFIRM: args.confirm,
    DISCORD_MCP_CONFIRM_WRITES: args['confirm-writes'] ? '1' : undefined,
    DISCORD_MCP_AUDIT_LOG: args['audit-log'] === undefined ? undefined : resolve(args['audit-log']),
    DISCORD_MCP_AUDIT_READS: args['audit-reads'] ? '1' : undefined,
    DISCORD_MCP_ACCEPT_USER_TOKEN_RISK: args['accept-user-token-risk'] ? '1' : undefined,
  }
  return Object.fromEntries(
    Object.entries(settings).filter((entry): entry is [string, string] => entry[1] !== undefined),
  )
}
