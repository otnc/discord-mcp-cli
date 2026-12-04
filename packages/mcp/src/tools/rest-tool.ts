import { z } from 'zod'
import type { McpTool } from './mcp-tool'

const restInput = {
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']),
  path: z.string().describe('Path such as /users/@me; absolute URLs and .. are refused'),
  query: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]))
    .optional()
    .describe('Query parameters'),
  body: z.unknown().optional().describe('JSON body'),
  reason: z.string().max(512).optional().describe('Reason for the guild audit log'),
}

/** Sends any request; exposed only when `DISCORD_MCP_ENABLE_REST` is set. */
export const restTool = {
  name: 'discord_rest',
  toolset: 'default',
  title: 'Send any Discord API request',
  description:
    'Send a request to any Discord REST API route, for operations no other tool covers. The path is relative to the API base of the profile, such as /channels/123/pins ("" for the webhook itself with a webhook profile).',
  profileTypes: ['bot', 'user', 'webhook', 'oauth'],
  access: 'destructive',
  input: restInput,
  accessOf: ({ method }) => (method === 'GET' ? 'read' : 'destructive'),
  run: (rest, { method, path, ...options }) => rest.request(method, path, options),
} satisfies McpTool<typeof restInput>
