import type { DiscordTool } from '@djsk/discord-mcp-cli-core'
import type { z } from 'zod'

/**
 * What the MCP server needs of a tool. `discord_rest` is one too, though it has
 * no CLI subcommand and no fixed routes.
 */
export type McpTool<Input extends z.ZodRawShape = z.ZodRawShape> = Omit<
  DiscordTool<Input>,
  'command' | 'routes'
> & {
  /** The access of one call, for a tool whose input decides it, such as `discord_rest`'s method. */
  accessOf?(input: z.infer<z.ZodObject<Input>>): DiscordTool['access']
}
