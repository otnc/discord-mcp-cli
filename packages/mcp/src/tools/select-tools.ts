import type { ProfileType, Toolset } from '@djsk/discord-mcp-cli-core'
import type { McpTool } from './mcp-tool'

export type ToolSelection = {
  toolsets: readonly Toolset[]
  readOnly: boolean
  enableRest: boolean
  profileType: ProfileType
}

/**
 * Picks the tools to expose: those in an enabled toolset that work with the
 * server profile's type, minus anything but `read` tools in read-only mode.
 * `restTool` is added only when explicitly enabled, and read-only mode wins
 * over that too.
 */
export const selectTools = (
  tools: readonly McpTool[],
  restTool: McpTool,
  { toolsets, readOnly, enableRest, profileType }: ToolSelection,
) =>
  [
    ...tools.filter((tool) => toolsets.includes(tool.toolset)),
    ...(enableRest ? [restTool] : []),
  ].filter(
    (tool) => tool.profileTypes.includes(profileType) && (!readOnly || tool.access === 'read'),
  )
