import { defineConfig } from 'vitest/config'

// pnpm run test:live: the tools against the live API, run by hand and never in CI.
export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.live.ts'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
