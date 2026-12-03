import type { ArgsDef } from 'citty'
import { defineCliCommand } from '../define-cli-command'
import { serverArgs, serverEnvFromArgs } from '../server-args'

const serveArgs = {
  ...serverArgs,
  http: {
    type: 'boolean',
    description:
      'Serve Streamable HTTP instead of stdio. Clients must send DISCORD_MCP_HTTP_TOKEN as a bearer token',
  },
  host: {
    type: 'string',
    valueHint: 'address',
    description: 'Address to bind with --http (default: 127.0.0.1)',
  },
  port: { type: 'string', valueHint: 'number', description: 'Port with --http (default: 3000)' },
  'allowed-hosts': {
    type: 'string',
    valueHint: 'names',
    description: 'Comma-separated hostnames the Host header may name with --http',
  },
} as const satisfies ArgsDef

export const serveCommand = defineCliCommand({
  meta: {
    name: 'serve',
    description:
      'Start the discord-mcp server, over stdio for an MCP client or over HTTP with --http. Options override the DISCORD_* environment variables.',
  },
  args: serveArgs,
  run: async (args) => {
    const launchArgs = [
      ...(args.http ? ['--http'] : []),
      ...(args.host === undefined ? [] : ['--host', args.host]),
      ...(args.port === undefined ? [] : ['--port', args.port]),
      ...(args['allowed-hosts'] === undefined ? [] : ['--allowed-hosts', args['allowed-hosts']]),
    ]
    // Imported here so the other commands do not load the MCP SDK.
    const { runDiscordMcp } = await import('@djsk/discord-mcp/run')
    await runDiscordMcp({ args: launchArgs, env: { ...process.env, ...serverEnvFromArgs(args) } })
  },
})
