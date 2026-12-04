import {
  createTargetGuard,
  type DiscordTool,
  gatewayStoreContext,
} from '@djsk/discord-mcp-cli-core'
import { type ArgsDef, defineCommand } from 'citty'
import { confirmOrRequireYes } from './confirm'
import { connect, loadCliConfig } from './connect'
import { connectionArgs } from './connection-args'
import { defineCliCommand } from './define-cli-command'
import { formatForHumans } from './format-for-humans'
import { gatewayStorePath } from './gateway-store-path'
import { describeToolFields, readToolInput, toolFieldArgs } from './tool-fields'

const toolCommand = (tool: DiscordTool) => {
  const fields = describeToolFields(tool.input)
  const commandName = tool.command.join(' ')
  const asksFirst = tool.access === 'destructive' || tool.confirmation !== undefined
  const args = {
    ...toolFieldArgs(fields),
    json: { type: 'boolean', description: 'Print the full result as JSON' },
    'read-only': { type: 'boolean', description: 'Refuse to run when the tool changes Discord' },
    ...(asksFirst
      ? { yes: { type: 'boolean', alias: 'y', description: 'Run without asking' } }
      : {}),
    ...connectionArgs,
  } satisfies ArgsDef
  return defineCliCommand({
    meta: { name: tool.command[1], description: tool.description },
    args,
    run: async (parsed) => {
      if (parsed['read-only'] === true && tool.access !== 'read') {
        throw new Error(`${commandName} changes Discord, which --read-only refuses`)
      }
      const input = readToolInput(tool.input, fields, parsed)
      if (asksFirst && parsed.yes !== true) {
        await confirmOrRequireYes(
          commandName,
          tool.confirmation?.(input) ?? `Run ${commandName} ${JSON.stringify(input)}?`,
        )
      }
      const { config } = await loadCliConfig(parsed)
      const { rest, profileName, profileType } = await connect(parsed, config)
      if (!tool.profileTypes.includes(profileType)) {
        throw new Error(
          `${commandName} does not work with the ${profileType} profile ${profileName}. It needs a ${tool.profileTypes.join(' or ')} profile.`,
        )
      }
      // A webhook only reaches its own channel, so the allowlists do not apply to it.
      if (profileType !== 'webhook') {
        await createTargetGuard({
          guilds: config?.allowedGuilds,
          channels: config?.allowedChannels,
        }).check(rest, tool.name, input)
      }
      const result = await tool.run(rest, input, gatewayStoreContext(gatewayStorePath)(profileName))
      process.stdout.write(
        `${parsed.json === true ? JSON.stringify(result ?? null, null, 2) : formatForHumans(result)}\n`,
      )
    },
  })
}

/**
 * Builds one subcommand per tool, grouped by noun, such as `message send` for
 * the tool whose `command` is `['message', 'send']`. Each takes the tool's
 * input as options, the profile options, `--json` and `--read-only`, which
 * refuses tools that change something; destructive tools and
 * tools with a `confirmation` ask first, or need `--yes` when nobody can answer.
 *
 * @example
 * defineCommand({ subCommands: { ...createToolCommands(allTools), rest: restCommand } })
 */
export const createToolCommands = (tools: readonly DiscordTool[]) =>
  Object.fromEntries(
    [...Map.groupBy(tools, (tool) => tool.command[0])].map(([noun, nounTools]) => [
      noun,
      defineCommand({
        meta: {
          name: noun,
          description: nounTools.map((tool) => tool.command[1]).join(', '),
        },
        subCommands: Object.fromEntries(
          nounTools.map((tool) => [tool.command[1], toolCommand(tool)]),
        ),
      }),
    ]),
  )
