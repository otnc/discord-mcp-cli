import type { RestClient } from '@djsk/discord-mcp-cli-core'
import type { z } from 'zod'
import type { Toolset } from '../settings'

export type ProfileType = 'bot' | 'user' | 'webhook'

/**
 * An operation as Discord's OpenAPI spec writes it, such as
 * `GET /channels/{channel_id}/messages`. Webhook profile tools name the full
 * `/webhooks/{webhook_id}/{webhook_token}` path, though they send paths relative to it.
 */
export type ApiRoute = `${'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} /${string}`

export type DiscordTool<Input extends z.ZodRawShape = z.ZodRawShape> = {
  name: string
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
  // Method syntax keeps the parameter bivariant, so tools with different inputs fit in one list.
  run(rest: RestClient, input: z.infer<z.ZodObject<Input>>): Promise<unknown>
}

/** Infers a tool's input type from its `input` shape. */
export const defineTool = <Input extends z.ZodRawShape>(tool: DiscordTool<Input>) => tool
