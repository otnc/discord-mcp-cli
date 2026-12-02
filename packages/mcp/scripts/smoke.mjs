// Starts the built server over stdio and lists its tools, to catch bundling
// mistakes that unit tests cannot see. No Discord credentials are needed.
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const listTools = async (env = {}) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../dist/index.mjs', import.meta.url))],
    env: { PATH: process.env.PATH ?? '', DISCORD_MCP_CLI_CONFIG: 'missing-config.jsonc', ...env },
    stderr: 'ignore',
  })
  const client = new Client({ name: 'smoke', version: '0.0.0' })
  await client.connect(transport)
  const { tools } = await client.listTools()
  await client.close()
  return tools.map((tool) => tool.name)
}

const defaults = await listTools()
if (!defaults.includes('discord_get_current_user')) {
  throw new Error(`Unexpected tools: ${defaults.join(', ')}`)
}
const all = await listTools({ DISCORD_TOOLSETS: 'all' })
if (!all.includes('discord_ban_member') || defaults.includes('discord_ban_member')) {
  throw new Error(`DISCORD_TOOLSETS=all did not add the opt-in tools: ${all.join(', ')}`)
}
console.log(
  `discord-mcp answered over stdio with ${defaults.length} default tools, ${all.length} with every toolset`,
)
