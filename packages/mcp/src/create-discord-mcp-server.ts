import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { createProfileClients } from './create-profile-clients'
import type { createTargetGuard } from './create-target-guard'
import type { DiscordTool } from './tools/define-tool'

export type DiscordMcpServerOptions = {
  version: string
  tools: readonly DiscordTool[]
  clients: ReturnType<typeof createProfileClients>
  guard: ReturnType<typeof createTargetGuard>
}

const formatResult = (result: unknown) =>
  result === undefined ? 'Done.' : JSON.stringify(result, null, 2)

/**
 * Builds an MCP server that exposes the given Discord tools. Every tool takes
 * an optional `profile` argument that switches the config profile for that
 * call; a call whose profile type the tool does not support fails, and so
 * does a bot or user call that `guard` finds outside the allowlist.
 */
export const createDiscordMcpServer = ({
  version,
  tools,
  clients,
  guard,
}: DiscordMcpServerOptions) => {
  const server = new McpServer({ name: 'discord-mcp', version })
  for (const tool of tools) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: z.object({
          ...tool.input,
          profile: z
            .string()
            .min(1)
            .optional()
            .describe('Config profile to use for this call (default: the server profile)'),
        }),
        annotations: {
          readOnlyHint: tool.access === 'read',
          destructiveHint: tool.access === 'destructive',
          openWorldHint: true,
        },
      },
      async ({ profile, ...input }) => {
        const client = await clients.get(profile)
        if (!tool.profileTypes.includes(client.profileType)) {
          throw new Error(
            `${tool.name} does not work with the ${client.profileType} profile ${client.name}. It needs a ${tool.profileTypes.join(' or ')} profile.`,
          )
        }
        // A webhook profile can only reach its own channel, so the allowlist does not apply.
        if (client.profileType !== 'webhook') await guard.check(client.rest, tool.name, input)
        const result = await tool.run(client.rest, input)
        return { content: [{ type: 'text', text: formatResult(result) }] }
      },
    )
  }
  return server
}
