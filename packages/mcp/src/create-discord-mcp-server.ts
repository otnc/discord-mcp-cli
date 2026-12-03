import type { AuditLog, createTargetGuard } from '@djsk/discord-mcp-cli-core'
import {
  acceptedContent,
  inputRequired,
  inputResponse,
  McpServer,
} from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { createProfileClients } from './create-profile-clients'
import type { McpTool } from './tools/mcp-tool'

const CONFIRMATION = 'confirmation'
const ConfirmationSchema = z.object({
  confirm: z.boolean().describe('Send it'),
})

export type DiscordMcpServerOptions = {
  version: string
  tools: readonly McpTool[]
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
      async ({ profile, ...input }, ctx) => {
        const client = await clients.get(profile)
        if (!tool.profileTypes.includes(client.profileType)) {
          throw new Error(
            `${tool.name} does not work with the ${client.profileType} profile ${client.name}. It needs a ${tool.profileTypes.join(' or ')} profile.`,
          )
        }
        // The client retries the call with the person's answer, so a tool with a
        // confirmation runs this handler twice: once to ask, once to act.
        const run = async () => {
          // A webhook profile can only reach its own channel, so the allowlist does not apply.
          if (client.profileType !== 'webhook') await guard.check(client.rest, tool.name, input)
          if (tool.confirmation) {
            const answer = inputResponse(ctx.mcpReq.inputResponses, CONFIRMATION)
            if (answer.kind === 'missing')
              return { kind: 'ask' as const, question: tool.confirmation(input) }
            const confirmed = acceptedContent(
              ctx.mcpReq.inputResponses,
              CONFIRMATION,
              ConfirmationSchema,
            )
            if (confirmed?.confirm !== true) {
              throw new Error(`${tool.name} was not confirmed, so nothing was sent.`)
            }
          }
          return {
            kind: 'done' as const,
            result: await tool.run(client.rest, input, client.context),
          }
        }
        const respond = (outcome: Awaited<ReturnType<typeof run>>) =>
          outcome.kind === 'ask'
            ? inputRequired({
                inputRequests: {
                  [CONFIRMATION]: inputRequired.elicit({
                    message: outcome.question,
                    requestedSchema: ConfirmationSchema,
                  }),
                },
              })
            : { content: [{ type: 'text' as const, text: formatResult(outcome.result) }] }
        if (!audit || (tool.access === 'read' && !auditReads)) return respond(await run())
        const entry = {
          tool: tool.name,
          profile: client.name,
          profileType: client.profileType,
          access: tool.access,
          input,
        }
        try {
          const outcome = await run()
          if (outcome.kind === 'done') await audit.record({ ...entry, outcome: 'ok' })
          return respond(outcome)
        } catch (error) {
          await audit.record({ ...entry, outcome: 'error', error: (error as Error).message })
          throw error
        }
      },
    )
  }
  return server
}
