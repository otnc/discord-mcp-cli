import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from 'node:fs'
import { dirname } from 'node:path'
import { createGatewayStoreReader } from './create-gateway-store-reader'
import { createGatewayStoreWriter } from './create-gateway-store-writer'

const BUSY_TIMEOUT_MS = 5000

// Loaded only when a store is opened: Node 22 prints an ExperimentalWarning on
// loading node:sqlite, which every CLI command would show if it were imported.
const loadDatabaseSync = () => process.getBuiltinModule('node:sqlite').DatabaseSync

/**
 * Opens the store file for the Gateway daemon, creating it and its directory.
 * WAL mode lets the MCP server and CLI read while the daemon writes.
 *
 * The store holds private messages and interaction tokens, so only its owner may read it. SQLite gives its WAL files the mode of the store file.
 *
 * @example
 * const { store, close } = openGatewayStoreWriter(defaultGatewayStorePath({ ... }))
 */
export const openGatewayStoreWriter = (path: string) => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  closeSync(openSync(path, 'a', 0o600))
  // An earlier version may have created the file readable by others.
  chmodSync(path, 0o600)
  const db = new (loadDatabaseSync())(path, { timeout: BUSY_TIMEOUT_MS })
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
  const db = new (loadDatabaseSync())(path, { readOnly: true, timeout: BUSY_TIMEOUT_MS })
  return { store: createGatewayStoreReader(db), close: () => db.close() }
}
