import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts'],
    // The first test of a file pays for loading and warming up its modules, such as every
    // tool's schema or the protobuf codecs, which takes seconds while 60 files share the CPU.
    testTimeout: 30_000,
  },
})
