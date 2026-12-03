import { allTools } from '@djsk/discord-mcp-cli-core'
import { defineCommand } from 'citty'
import packageJson from '../package.json' with { type: 'json' }
import { doctorCommand } from './commands/doctor-command'
import { gatewayCommand } from './commands/gateway-command'
import { listenCommand } from './commands/listen-command'
import { mcpCommand } from './commands/mcp-command'
import { restCommand } from './commands/rest-command'
import { serveCommand } from './commands/serve-command'
import { setupCommand } from './commands/setup-command'
import { createToolCommands } from './create-tool-commands'

export const mainCommand = defineCommand({
  meta: {
    name: 'discord-cli',
    version: packageJson.version,
    description: packageJson.description,
  },
  subCommands: {
    ...createToolCommands(allTools),
    rest: restCommand,
    listen: listenCommand,
    gateway: gatewayCommand,
    doctor: doctorCommand,
    mcp: mcpCommand,
    serve: serveCommand,
    setup: setupCommand,
  },
})
