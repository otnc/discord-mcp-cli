import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createGatewayStoreReader } from './create-gateway-store-reader'
import { createGatewayStoreWriter } from './create-gateway-store-writer'

const BUSY_TIMEOUT_MS = 5000

/**
 * Opens the store file for the Gateway daemon, creating it and its directory.
 * WAL mode lets the MCP server and CLI read while the daemon writes.
 *
 * @example
 * const { store, close } = openGatewayStoreWriter(defaultGatewayStorePath({ ... }))
 */
export const openGatewayStoreWriter = (path: string) => {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path, { timeout: BUSY_TIMEOUT_MS })
  db.exec('PRAGMA journal_mode = WAL')
  return { store: createGatewayStoreWriter(db), close: () => db.close() }
}

/**
 * Opens the store file read-only. Throws when there is none yet, which means
 * the Gateway daemon has not run for this profile.
 */
export const openGatewayStoreReader = (path: string, profileName: string) => {
  if (!existsSync(path)) {
    throw new Error(
      `No Gateway store at ${path}. Start discord-cli gateway --profile ${profileName} and keep it running to receive events.`,
    )
  }
  const db = new DatabaseSync(path, { readOnly: true, timeout: BUSY_TIMEOUT_MS })
  return { store: createGatewayStoreReader(db), close: () => db.close() }
}
