// Starts the built server over stdio and lists its tools, to catch bundling
// mistakes that unit tests cannot see. No Discord credentials are needed.
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../dist/index.mjs', import.meta.url))],
  env: { PATH: process.env.PATH ?? '', DISCORD_MCP_CLI_CONFIG: 'missing-config.jsonc' },
  stderr: 'ignore',
})
const client = new Client({ name: 'smoke', version: '0.0.0' })
await client.connect(transport)
const { tools } = await client.listTools()
await client.close()

if (!tools.some((tool) => tool.name === 'discord_get_current_user')) {
  throw new Error(`Unexpected tools: ${tools.map((tool) => tool.name).join(', ')}`)
}
console.log(`discord-mcp answered over stdio with ${tools.length} tools`)
