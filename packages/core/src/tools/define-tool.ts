import type { z } from 'zod'
import type { GatewayStoreReader } from '../gateway-store/create-gateway-store-reader'
import type { RestClient } from '../rest/rest-client'
import type { Toolset } from './toolsets'

export type ProfileType = 'bot' | 'user' | 'webhook' | 'oauth'

/**
 * An operation as Discord's OpenAPI spec writes it, such as
 * `GET /channels/{channel_id}/messages`. Webhook profile tools name the full
 * `/webhooks/{webhook_id}/{webhook_token}` path, though they send paths relative to it.
 */
export type ApiRoute = `${'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} /${string}`

/** What a tool may use besides the REST client. */
export type ToolContext = {
  /**
   * The Gateway store of the profile the call uses, as the Gateway daemon
   * fills it. Throws when there is none, such as before the daemon first ran
   * or where the server cannot read files.
   */
  gatewayStore(): GatewayStoreReader
}

export type DiscordTool<Input extends z.ZodRawShape = z.ZodRawShape> = {
  name: string
  /** The `discord-cli` subcommand that runs the tool, as a noun and a verb, such as `['message', 'send']`. */
  command: readonly [noun: string, verb: string]
  toolset: Toolset
  title: string
  description: string
  /** Profile types the request works for. The tool is hidden when the server profile is another type. */
  profileTypes: readonly ProfileType[]
  /** `read` tools stay in read-only mode; `destructive` tools are marked for client confirmation. */
  access: 'read' | 'write' | 'destructive'
  /** Every route `run` can send. docs/coverage.md is generated from these. */
  routes: readonly ApiRoute[]
  input: Input
  /**
   * For tools that spend money or redeem something: the question a person must
   * answer yes to before the call is sent. The MCP server asks through
   * elicitation, and the CLI asks like it does for destructive commands.
   */
  confirmation?(input: z.infer<z.ZodObject<Input>>): string
  // Method syntax keeps the parameter bivariant, so tools with different inputs fit in one list.
  run(rest: RestClient, input: z.infer<z.ZodObject<Input>>, context: ToolContext): Promise<unknown>
}

/** Infers a tool's input type from its `input` shape. */
export const defineTool = <Input extends z.ZodRawShape>(tool: DiscordTool<Input>) => tool
