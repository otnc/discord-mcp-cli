import {
  type createTargetGuard,
  type DiscordTool,
  MfaRequiredError,
  type ProfileType,
} from '@djsk/discord-mcp-cli-core'
import {
  acceptedContent,
  inputRequired,
  inputResponse,
  McpServer,
} from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { createProfileClients } from './create-profile-clients'
import { redactInput } from './redact-input'
import type { McpTool } from './tools/mcp-tool'

const CONFIRMATION = 'confirmation'
const ConfirmationSchema = z.object({
  confirm: z.boolean().describe('Send it'),
})
const MFA = 'mfa'
const MfaCodeSchema = z.object({
  code: z.string().trim().min(1).describe('Code from your authenticator app, or a backup code'),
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
  /**
   * The arguments, fixed ones included, without `profile` and `confirm`.
   * Tokens and secrets are redacted, and data URIs replaced by their type and size.
   */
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
  /**
   * Config profiles a tool call may name. With one name, tools take no
   * `profile` argument and always use it; unset allows every profile.
   */
  allowedProfiles?: ReadonlySet<string>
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
  allowedProfiles,
  subject,
}: DiscordMcpServerOptions) => {
  const confirms = (access: DiscordTool['access']) =>
    access === 'destructive' || (confirm.writes && access === 'write')
  const server = new McpServer({ name: 'discord-mcp', version })
  for (const tool of tools) {
    const fixed = fixedArguments.get(tool.name) ?? {}
    const onlyProfile = allowedProfiles?.size === 1 ? [...allowedProfiles][0] : undefined
    const profileArgument =
      onlyProfile !== undefined
        ? {}
        : {
            profile:
              allowedProfiles === undefined
                ? z
                    .string()
                    .min(1)
                    .optional()
                    .describe('Config profile to use for this call (default: the server profile)')
                : z
                    .enum([...allowedProfiles] as [string, ...string[]])
                    .optional()
                    .describe('Config profile to use for this call (default: the server profile)'),
          }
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
          ...profileArgument,
          ...confirmArgument,
        }),
        annotations: {
          readOnlyHint: tool.access === 'read',
          destructiveHint: tool.access === 'destructive',
          openWorldHint: true,
        },
      },
      async (args, ctx) => {
        const {
          profile,
          confirm: confirmed,
          ...sent
        } = args as typeof args & {
          profile?: string
        }
        const input = { ...sent, ...fixed }
        if (
          profile !== undefined &&
          allowedProfiles !== undefined &&
          !allowedProfiles.has(profile)
        ) {
          throw new Error(
            `Profile ${profile} is not one this server allows. It allows: ${[...allowedProfiles].join(', ')}.`,
          )
        }
        const client = await clients.get(onlyProfile ?? profile)
        if (!tool.profileTypes.includes(client.profileType)) {
          throw new Error(
            `${tool.name} does not work with the ${client.profileType} profile ${client.name}. It needs a ${tool.profileTypes.join(' or ')} profile.`,
          )
        }
        // The client retries the call with the person's answer, so a tool with a
        // confirmation runs this handler twice: once to ask, once to act.
        // MFA asks the same way, once Discord refuses the call without it.
        const mfaCode = acceptedContent(ctx.mcpReq.inputResponses, MFA, MfaCodeSchema)?.code
        const run = async () => {
          if (
            inputResponse(ctx.mcpReq.inputResponses, MFA).kind !== 'missing' &&
            mfaCode === undefined
          ) {
            throw new Error(`${tool.name} needs multi-factor authentication, which was not given.`)
          }
          const describeCall = () =>
            tool.confirmation?.(input) ?? `${tool.title}? ${JSON.stringify(redactInput(input))}`
          // A webhook profile can only reach its own channel, so the allowlist does not apply.
          if (client.profileType !== 'webhook') await guard.check(client.rest, tool.name, input)
          const needsConfirmation = confirms(tool.accessOf?.(input) ?? tool.access)
          if (confirm.mode === 'flag' && needsConfirmation && confirmed !== true) {
            throw new Error(
              `${tool.name} changes Discord, so this server needs confirm: true. Ask the person whether to go ahead, then call it again with confirm: true.`,
            )
          }
          // The person typed the MFA code into a question that described this call, which confirms it.
          if (
            mfaCode === undefined &&
            (tool.confirmation || (confirm.mode === 'elicit' && needsConfirmation))
          ) {
            const answer = inputResponse(ctx.mcpReq.inputResponses, CONFIRMATION)
            if (answer.kind === 'missing') {
              return {
                kind: 'ask' as const,
                key: CONFIRMATION,
                request: inputRequired.elicit({
                  message: describeCall(),
                  requestedSchema: ConfirmationSchema,
                }),
              }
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
          // Only a code the person typed verifies MFA; without one, the refusal turns into the question.
          const rest = client.mfaVerifier(subject).withVerification(async (required) => {
            if (mfaCode === undefined) throw required
            return mfaCode
          })
          try {
            return { kind: 'done' as const, result: await tool.run(rest, input, client.context) }
          } catch (error) {
            if (!(error instanceof MfaRequiredError) || mfaCode !== undefined) throw error
            return {
              kind: 'ask' as const,
              key: MFA,
              request: inputRequired.elicit({
                message: `${describeCall()} Discord asks for multi-factor authentication first: enter the code from your authenticator app, or a backup code.`,
                requestedSchema: MfaCodeSchema,
              }),
            }
          }
        }
        const respond = (outcome: Awaited<ReturnType<typeof run>>) =>
          outcome.kind === 'ask'
            ? inputRequired({ inputRequests: { [outcome.key]: outcome.request } })
            : { content: [{ type: 'text' as const, text: formatResult(outcome.result) }] }
        if (!audit || (tool.access === 'read' && !auditReads)) return respond(await run())
        const entry = {
          ...(subject === undefined ? {} : { subject }),
          tool: tool.name,
          profile: client.name,
          profileType: client.profileType,
          access: tool.access,
          input: redactInput(input),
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
