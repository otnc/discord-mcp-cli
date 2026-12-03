import { allTools } from '@djsk/discord-mcp-cli-core'
import { defineCommand } from 'citty'
import packageJson from '../package.json' with { type: 'json' }
import { doctorCommand } from './commands/doctor-command'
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
    doctor: doctorCommand,
    mcp: mcpCommand,
    serve: serveCommand,
    setup: setupCommand,
  },
})
