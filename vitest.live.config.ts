import { existsSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

// Variables already set in the shell win over the ones in .env.
if (existsSync('.env')) process.loadEnvFile('.env')

// pnpm run test:live: the tools against the live API, run by hand and never in CI.
export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.live.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
