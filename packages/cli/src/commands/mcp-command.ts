import { type ArgsDef, defineCommand } from 'citty'
import { defineCliCommand } from '../define-cli-command'
import {
  defaultShell,
  MCP_CLIENTS,
  type McpClient,
  renderMcpClientConfig,
  SHELLS,
} from '../render-mcp-client-config'
import { serverArgs, serverEnvFromArgs } from '../server-args'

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
  ...serverArgs,
} as const satisfies ArgsDef

const printConfigCommand = defineCliCommand({
  meta: {
    name: 'print-config',
    description:
      'Print the config that starts the discord-mcp server for an MCP client. Tokens are never printed; the server reads them from the config file or environment.',
  },
  args: printConfigArgs,
  run: async (args) => {
    const env = serverEnvFromArgs(args)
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
