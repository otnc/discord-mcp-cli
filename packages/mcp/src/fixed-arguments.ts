import { z } from 'zod'
import type { McpTool } from './tools/mcp-tool'

/**
 * The fixed argument values each tool takes, keyed by tool name, and the
 * argument names that none of `tools` takes. A tool gets the values of every
 * argument it has, optional ones included.
 *
 * Throws when a value is one a tool would refuse, naming the tool and argument.
 *
 * @example
 * const { byTool, unused } = fixedArgumentsByTool(tools, { guild_id: '123456789012345678' })
 * byTool.get('discord_get_guild') // => { guild_id: '123456789012345678' }
 */
export const fixedArgumentsByTool = (
  tools: readonly McpTool[],
  values: Readonly<Record<string, unknown>>,
) => {
  const byTool = new Map(
    tools.flatMap((tool) => {
      const shape = Object.fromEntries(
        Object.entries(tool.input).filter(([name]) => Object.hasOwn(values, name)),
      )
      if (Object.keys(shape).length === 0) return []
      const result = z
        .strictObject(shape)
        .safeParse(Object.fromEntries(Object.keys(shape).map((name) => [name, values[name]])))
      if (!result.success) {
        throw new Error(
          `DISCORD_MCP_FIXED_ARGUMENTS does not fit ${tool.name}:\n${z.prettifyError(result.error)}`,
        )
      }
      return [[tool.name, result.data as Readonly<Record<string, unknown>>] as const]
    }),
  )
  const taken = new Set([...byTool.values()].flatMap((fixed) => Object.keys(fixed)))
  return { byTool, unused: Object.keys(values).filter((name) => !taken.has(name)) }
}
