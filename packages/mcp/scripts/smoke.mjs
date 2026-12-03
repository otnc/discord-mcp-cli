// Starts the built server over stdio and lists its tools, to catch bundling
// mistakes that unit tests cannot see. No Discord credentials are needed.
// It also starts it through `discord-cli serve`, so the CLI must be built too.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

// The library entry runs on Workers without nodejs_compat, so nothing it
// loads, through its own chunks, may import a node: module.
const nodeImportsOf = async (file, seen = new Set()) => {
  if (seen.has(file.href)) return []
  seen.add(file.href)
  const code = await readFile(file, 'utf8')
  const specifiers = [...code.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1])
  const nested = await Promise.all(
    specifiers
      .filter((specifier) => specifier.startsWith('./'))
      .map((specifier) => nodeImportsOf(new URL(specifier, file), seen)),
  )
  return [...specifiers.filter((specifier) => specifier.startsWith('node:')), ...nested.flat()]
}
const libraryNodeImports = await nodeImportsOf(new URL('../dist/index.mjs', import.meta.url))
if (libraryNodeImports.length > 0) {
  throw new Error(`The library entry imports ${libraryNodeImports.join(', ')}`)
}
const { createDiscordMcpApp } = await import('../dist/index.mjs')
const health = await createDiscordMcpApp({
  env: { DISCORD_MCP_HTTP_TOKEN: 'smoke-test-token-that-is-long-enough-0123', DISCORD_BOT_TOKEN: 'x' },
}).request('/health')
if (health.status !== 200) throw new Error(`The library app answered /health with ${health.status}`)
console.log('the library entry imports no node: modules and answers /health')

const serverBin = fileURLToPath(new URL('../dist/bin.mjs', import.meta.url))
const cliBin = fileURLToPath(new URL('../../cli/dist/index.mjs', import.meta.url))

const listTools = async (env = {}, args = [serverBin]) => {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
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

const served = await listTools({}, [cliBin, 'serve', '--toolsets', 'default,moderation'])
if (!served.includes('discord_ban_member') || served.length >= all.length) {
  throw new Error(`discord-cli serve --toolsets did not choose the tools: ${served.join(', ')}`)
}
console.log(`discord-cli serve answered over stdio with ${served.length} tools for --toolsets`)

// HTTP mode: start the server on a free port and talk to it with the token.
const { spawn } = await import('node:child_process')
const { createServer } = await import('node:net')
const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client')

const port = await new Promise((resolve) => {
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
const token = 'smoke-test-token-that-is-long-enough-0123'
const server = spawn(
  process.execPath,
  [serverBin, '--http', '--port', String(port)],
  {
    env: {
      PATH: process.env.PATH ?? '',
      DISCORD_MCP_CLI_CONFIG: 'missing-config.jsonc',
      DISCORD_MCP_HTTP_TOKEN: token,
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  },
)
try {
  await new Promise((resolve, reject) => {
    server.stderr.on('data', (chunk) => {
      if (String(chunk).includes('Serving MCP at')) resolve()
    })
    server.on('exit', (code) => reject(new Error(`HTTP server exited with ${code}`)))
  })
  const url = `http://127.0.0.1:${port}`
  const unauthorized = await fetch(`${url}/mcp`, { method: 'POST' })
  if (unauthorized.status !== 401) throw new Error(`/mcp without a token answered ${unauthorized.status}`)
  const client = new Client({ name: 'smoke', version: '0.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  )
  const { tools } = await client.listTools()
  await client.close()
  if (tools.length !== defaults.length) {
    throw new Error(`HTTP listed ${tools.length} tools, stdio ${defaults.length}`)
  }
  console.log(`discord-mcp answered over HTTP with ${tools.length} tools`)
} finally {
  server.kill()
}
