import { defineCommand } from 'citty'
import packageJson from '../package.json' with { type: 'json' }
import { doctorCommand } from './commands/doctor-command'
import { mcpCommand } from './commands/mcp-command'
import { restCommand } from './commands/rest-command'

export const mainCommand = defineCommand({
  meta: {
    name: 'discord-cli',
    version: packageJson.version,
    description: packageJson.description,
  },
  subCommands: {
    rest: restCommand,
    doctor: doctorCommand,
    mcp: mcpCommand,
  },
})
