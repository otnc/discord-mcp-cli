import type { ArgsDef } from 'citty'

/** Options that choose the config file and the profile, shared by every command that talks to Discord. */
export const connectionArgs = {
  profile: {
    type: 'string',
    alias: 'p',
    valueHint: 'name',
    description: 'Profile from the config file',
  },
  config: {
    type: 'string',
    valueHint: 'path',
    description:
      'Config file (default: $DISCORD_MCP_CLI_CONFIG, else discord-mcp-cli/config.jsonc in the user config directory)',
  },
  token: {
    type: 'string',
    valueHint: 'token',
    description:
      'Token to use. It stays in shell history and is visible in process lists; prefer --token-env',
  },
  'token-env': {
    type: 'string',
    valueHint: 'name',
    description: 'Environment variable that holds the token',
  },
  'token-type': {
    type: 'enum',
    options: ['bot', 'user', 'webhook', 'oauth'],
    description:
      'What --token or --token-env holds: a bot or user token, a webhook URL, or an OAuth2 access token (oauth) (default: bot)',
  },
  'accept-user-token-risk': {
    type: 'boolean',
    description:
      "Allow a user token for this run. Automating a user account breaks Discord's Terms of Service and can get it banned",
  },
} as const satisfies ArgsDef
