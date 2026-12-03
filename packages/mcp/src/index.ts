#!/usr/bin/env node
import { runDiscordMcp } from './run-discord-mcp'

try {
  await runDiscordMcp({ args: process.argv.slice(2), env: process.env })
} catch (error) {
  process.stderr.write(`discord-mcp: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
