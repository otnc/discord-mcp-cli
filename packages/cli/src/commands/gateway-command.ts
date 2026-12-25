import { appendFileSync } from 'node:fs'
import {
  GATEWAY_ALIVE_INTERVAL_MS,
  type GatewayDispatch,
  openGatewayStoreWriter,
} from '@djsk/discord-mcp-cli-core'
import type { ArgsDef } from 'citty'
import { z } from 'zod'
import { loadCliConfig } from '../connect'
import { connectionArgs } from '../connection-args'
import { defineCliCommand } from '../define-cli-command'
import { gatewayArgs } from '../gateway-args'
import { gatewayEventLine } from '../gateway-event-line'
import { gatewayStorePath } from '../gateway-store-path'
import { openGateway } from '../open-gateway'
import { runUntilStopped } from '../run-until-stopped'

const DAY_MS = 24 * 60 * 60 * 1000
const PRUNE_INTERVAL_MS = 60 * 60 * 1000

const RetentionDaysSchema = z
  .string()
  .regex(/^[1-9]\d*$/, 'Expected --retention-days to be a positive integer')
  .transform(Number)

const gatewayCommandArgs = {
  'retention-days': {
    type: 'string',
    valueHint: 'days',
    description: 'Delete stored events and messages older than this (default: 7)',
  },
  jsonl: {
    type: 'string',
    valueHint: 'path',
    description: 'Also append each event to this file as a JSON line',
  },
  ...gatewayArgs,
  ...connectionArgs,
} as const satisfies ArgsDef

const log = (message: string) => process.stderr.write(`discord-cli: ${message}\n`)

export const gatewayCommand = defineCliCommand({
  meta: {
    name: 'gateway',
    description:
      'Stay connected to the Gateway and store received messages and events for the inbox and interactions tools, until Ctrl-C.',
  },
  args: gatewayCommandArgs,
  run: async (args) => {
    const retentionMs =
      (args['retention-days'] === undefined
        ? 7
        : RetentionDaysSchema.parse(args['retention-days'])) * DAY_MS
    const { config } = await loadCliConfig(args)
    const { gateway, profileName } = await openGateway(args, config)
    const path = gatewayStorePath(profileName)
    const { store, close } = openGatewayStoreWriter(path)
    const now = () => new Date().toISOString()
    // The store may still hold the session of a run that was killed, which must not be used.
    store.setStatus('connecting', now())
    const prune = () => store.prune(new Date(Date.now() - retentionMs).toISOString())
    prune()
    const pruneTimer = setInterval(prune, PRUNE_INTERVAL_MS)
    const aliveTimer = setInterval(() => store.markAlive(now()), GATEWAY_ALIVE_INTERVAL_MS)
    log(`Storing Gateway events of ${profileName} in ${path}`)

    // One event that cannot be stored must not stop the daemon, so each is handled on its own.
    gateway.events.on('dispatch', (event: GatewayDispatch) => {
      try {
        store.record(event, now())
        if (args.jsonl !== undefined) {
          appendFileSync(args.jsonl, gatewayEventLine(event), { mode: 0o600 })
        }
        if (event.t === 'READY' || event.t === 'RESUMED') {
          store.setStatus('connected', now(), event.t === 'READY' ? 'New session' : 'Resumed')
          log(event.t === 'READY' ? 'Connected' : 'Resumed the session')
        }
      } catch (error) {
        log(`Could not store ${event.t}: ${(error as Error).message}`)
      }
    })
    gateway.events.on('reconnecting', (reason, delayMs) => {
      store.setStatus('reconnecting', now(), reason)
      log(`${reason}; reconnecting in ${Math.round(delayMs)} ms`)
    })
    try {
      await runUntilStopped(gateway)
      store.setStatus('stopped', now(), 'Stopped by the user')
    } catch (error) {
      store.setStatus('stopped', now(), (error as Error).message)
      throw error
    } finally {
      clearInterval(pruneTimer)
      clearInterval(aliveTimer)
      close()
    }
  },
})
