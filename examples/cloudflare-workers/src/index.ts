import { env } from 'cloudflare:workers'
import { createDiscordMcpApp } from '@djsk/discord-mcp'

export default createDiscordMcpApp({ env })
