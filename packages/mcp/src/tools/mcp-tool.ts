import type { DiscordTool } from '@djsk/discord-mcp-cli-core'
import type { z } from 'zod'

/**
 * What the MCP server needs of a tool. `discord_rest` is one too, though it has
 * no CLI subcommand and no fixed routes.
 */
export type McpTool<Input extends z.ZodRawShape = z.ZodRawShape> = Omit<
  DiscordTool<Input>,
  'command' | 'routes'
>
