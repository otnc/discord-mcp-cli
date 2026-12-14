import type { ProfileType, Toolset } from '@djsk/discord-mcp-cli-core'
import type { McpTool } from './mcp-tool'

export type ToolSelection = {
  toolsets: readonly Toolset[]
  readOnly: boolean
  enableRest: boolean
  profileType: ProfileType
  /** Names to keep out of the other choices; unset keeps them all. */
  tools?: ReadonlySet<string>
  /** Names to leave out. */
  disabledTools?: ReadonlySet<string>
}

/**
 * Picks the tools to expose: those in an enabled toolset that work with the
 * server profile's type, minus anything but `read` tools in read-only mode.
 * `restTool` is added only when explicitly enabled, and read-only mode wins
 * over that too. `tools` then keeps only the tools it names, and
 * `disabledTools` drops the ones it names.
 */
export const selectTools = (
  tools: readonly McpTool[],
  restTool: McpTool,
  { toolsets, readOnly, enableRest, profileType, tools: named, disabledTools }: ToolSelection,
) =>
  [
    ...tools.filter((tool) => toolsets.includes(tool.toolset)),
    ...(enableRest ? [restTool] : []),
  ].filter(
    (tool) =>
      tool.profileTypes.includes(profileType) &&
      (!readOnly || tool.access === 'read') &&
      (named === undefined || named.has(tool.name)) &&
      !disabledTools?.has(tool.name),
  )
