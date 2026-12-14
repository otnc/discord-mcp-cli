import type { createTargetGuard, DiscordTool, ProfileType } from '@djsk/discord-mcp-cli-core'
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

/**
 * Which calls a person confirms first, and how. `elicit` asks the person
 * through the client; `flag` makes the model pass `confirm: true`, which
 * clients show the person when they approve the call. Destructive calls are
 * confirmed, and write calls too with `writes`. Tools that spend money or
 * redeem something always ask, whatever the mode.
 */
export type ConfirmSettings = { mode: 'off' | 'elicit' | 'flag'; writes: boolean }

/** One call of a tool, as the audit log records it. */
export type AuditEntry = {
  /** Who sent the call, when the HTTP app was given an `authorize` step. */
  subject?: string
  tool: string
  profile: string
  profileType: ProfileType
  access: DiscordTool['access']
  /** The arguments, fixed ones included, without `profile` and `confirm`. */
  input: Record<string, unknown>
  /** `error` covers refused calls too, such as one outside the allowlist or not confirmed. */
  outcome: 'ok' | 'error'
  error?: string
}

export type DiscordMcpServerOptions = {
  version: string
  tools: readonly McpTool[]
  clients: ReturnType<typeof createProfileClients>
  guard: Pick<ReturnType<typeof createTargetGuard>, 'check'>
  /** Records every call of a write or destructive tool, refused ones included. */
  audit?: { record: (entry: AuditEntry) => Promise<void> }
  /** Records read tool calls in `audit` too. */
  auditReads?: boolean
  confirm: ConfirmSettings
  /**
   * Argument values the server sets, by tool name, from `fixedArgumentsByTool`.
   * They are left out of the tool schema and replace what the caller sends.
   */
  fixedArguments?: ReadonlyMap<string, Readonly<Record<string, unknown>>>
  /** Who the calls come from, such as the signed-in user of an HTTP request; added to audit entries. */
  subject?: string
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
  confirm,
  fixedArguments = new Map(),
  subject,
}: DiscordMcpServerOptions) => {
  const confirms = (access: DiscordTool['access']) =>
    access === 'destructive' || (confirm.writes && access === 'write')
  const server = new McpServer({ name: 'discord-mcp', version })
  for (const tool of tools) {
    const fixed = fixedArguments.get(tool.name) ?? {}
    const confirmArgument: { confirm?: z.ZodOptional<z.ZodBoolean> } =
      confirm.mode === 'flag' && confirms(tool.access)
        ? {
            confirm: z
              .boolean()
              .optional()
              .describe(
                'true once the person has agreed to this change; without it, the call is refused',
              ),
          }
        : {}
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: z.object({
          ...Object.fromEntries(
            Object.entries(tool.input).filter(([name]) => !Object.hasOwn(fixed, name)),
          ),
          profile: z
            .string()
            .min(1)
            .optional()
            .describe('Config profile to use for this call (default: the server profile)'),
          ...confirmArgument,
        }),
        annotations: {
          readOnlyHint: tool.access === 'read',
          destructiveHint: tool.access === 'destructive',
          openWorldHint: true,
        },
      },
      async ({ profile, confirm: confirmed, ...sent }, ctx) => {
        const input = { ...sent, ...fixed }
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
          const needsConfirmation = confirms(tool.accessOf?.(input) ?? tool.access)
          if (confirm.mode === 'flag' && needsConfirmation && confirmed !== true) {
            throw new Error(
              `${tool.name} changes Discord, so this server needs confirm: true. Ask the person whether to go ahead, then call it again with confirm: true.`,
            )
          }
          if (tool.confirmation || (confirm.mode === 'elicit' && needsConfirmation)) {
            const answer = inputResponse(ctx.mcpReq.inputResponses, CONFIRMATION)
            if (answer.kind === 'missing') {
              const question =
                tool.confirmation?.(input) ?? `${tool.title}? ${JSON.stringify(input)}`
              return { kind: 'ask' as const, question }
            }
            const accepted = acceptedContent(
              ctx.mcpReq.inputResponses,
              CONFIRMATION,
              ConfirmationSchema,
            )
            if (accepted?.confirm !== true) {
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
          ...(subject === undefined ? {} : { subject }),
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
