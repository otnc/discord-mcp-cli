import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: ['src/bin.ts', 'src/index.ts', 'src/run-discord-mcp.ts'],
  format: 'esm',
  clean: true,
  target: 'node22',
  platform: 'node',
  dts: true,
})
