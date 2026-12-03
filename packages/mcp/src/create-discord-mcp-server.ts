import type { AuditLog, createTargetGuard } from '@djsk/discord-mcp-cli-core'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { createProfileClients } from './create-profile-clients'
import type { DiscordTool } from './tools/define-tool'

export type DiscordMcpServerOptions = {
  version: string
  tools: readonly DiscordTool[]
  clients: ReturnType<typeof createProfileClients>
  guard: Pick<ReturnType<typeof createTargetGuard>, 'check'>
  /** Records every call of a write or destructive tool, refused ones included. */
  audit?: AuditLog
  /** Records read tool calls in `audit` too. */
  auditReads?: boolean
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
  audit,
  auditReads = false,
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
        const run = async () => {
          // A webhook profile can only reach its own channel, so the allowlist does not apply.
          if (client.profileType !== 'webhook') await guard.check(client.rest, tool.name, input)
          return tool.run(client.rest, input)
        }
        if (!audit || (tool.access === 'read' && !auditReads)) {
          return { content: [{ type: 'text', text: formatResult(await run()) }] }
        }
        const entry = {
          tool: tool.name,
          profile: client.name,
          profileType: client.profileType,
          access: tool.access,
          input,
        }
        try {
          const result = await run()
          await audit.record({ ...entry, outcome: 'ok' })
          return { content: [{ type: 'text', text: formatResult(result) }] }
        } catch (error) {
          await audit.record({ ...entry, outcome: 'error', error: (error as Error).message })
          throw error
        }
      },
    )
  }
  return server
}
