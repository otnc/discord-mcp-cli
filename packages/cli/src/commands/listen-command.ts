import type { ArgsDef } from 'citty'
import { loadCliConfig } from '../connect'
import { connectionArgs } from '../connection-args'
import { defineCliCommand } from '../define-cli-command'
import { gatewayArgs } from '../gateway-args'
import { gatewayEventLine } from '../gateway-event-line'
import { openGateway } from '../open-gateway'
import { runUntilStopped } from '../run-until-stopped'

const listenArgs = {
  events: {
    type: 'string',
    valueHint: 'types',
    description: 'Comma-separated event types to print, such as MESSAGE_CREATE (default: all)',
  },
  ...gatewayArgs,
  ...connectionArgs,
} as const satisfies ArgsDef

export const listenCommand = defineCliCommand({
  meta: {
    name: 'listen',
    description:
      'Connect to the Gateway and print each event as a JSON line until Ctrl-C. Nothing is stored; use discord-cli gateway for that.',
  },
  args: listenArgs,
  run: async (args) => {
    const { config } = await loadCliConfig(args)
    const { gateway } = await openGateway(args, config)
    const types =
      args.events === undefined
        ? undefined
        : new Set(args.events.split(',').map((type) => type.trim().toUpperCase()))
    gateway.events.on('dispatch', (event) => {
      if (types === undefined || types.has(event.t)) process.stdout.write(gatewayEventLine(event))
    })
    gateway.events.on('reconnecting', (reason, delayMs) => {
      process.stderr.write(`discord-cli: ${reason}; reconnecting in ${Math.round(delayMs)} ms\n`)
    })
    await runUntilStopped(gateway)
  },
})
