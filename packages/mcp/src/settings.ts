import {
  allTools,
  MENTION_TYPES,
  type MentionType,
  TOOLSETS,
  type Toolset,
} from '@djsk/discord-mcp-cli-core'
import { z } from 'zod'
import { HostListSchema } from './host-list-schema'
import { restTool } from './tools/rest-tool'

const flagSchema = z
  .enum(['', '0', '1', 'false', 'true'])
  .default('')
  .transform((value) => value === '1' || value === 'true')

const toolsetsSchema = z
  .string()
  .default('default')
  .transform((value) =>
    value
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.enum([...TOOLSETS, 'all'])))
  .transform((names): readonly Toolset[] =>
    names.includes('all') ? TOOLSETS : names.filter((name) => name !== 'all'),
  )

const snowflakeListSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().regex(/^\d{17,20}$/, 'Expected a comma-separated list of IDs')))
  .transform((ids) => (ids.length === 0 ? undefined : new Set(ids)))

const profileNamesSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  )
  .transform((names) => (names.length === 0 ? undefined : new Set(names)))

const TOOL_NAMES = new Set([...allTools.map((tool) => tool.name), restTool.name])

const toolNamesSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  )
  .pipe(
    z.array(
      z.string().refine((name) => TOOL_NAMES.has(name), {
        error: (issue) => `No tool is named ${String(issue.input)}`,
      }),
    ),
  )
  .transform((names) => (names.length === 0 ? undefined : new Set(names)))

// `none` stands for the empty list, which an empty variable cannot say, since empty means unset.
const mentionTypesSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  )
  .pipe(z.union([z.tuple([]), z.tuple([z.literal('none')]), z.array(z.enum(MENTION_TYPES)).min(1)]))
  .transform((names): ReadonlySet<MentionType> | undefined =>
    names.length === 0 ? undefined : new Set(names.filter((name) => name !== 'none')),
  )

/** Server settings read from the environment that the MCP client starts the server with. */
export const SettingsSchema = z.object({
  /** Config profile used when a tool call names none. */
  DISCORD_PROFILE: z.string().min(1).optional(),
  /**
   * Comma-separated config profiles a tool call may name; unset allows every
   * profile. With one name, tools take no `profile` argument and always use it.
   */
  DISCORD_MCP_ALLOWED_PROFILES: profileNamesSchema,
  /** Comma-separated toolsets to expose, or `all`. */
  DISCORD_TOOLSETS: toolsetsSchema,
  /** Tool names to expose, out of those the other settings select; unset keeps them all. */
  DISCORD_MCP_TOOLS: toolNamesSchema,
  /** Tool names never to expose, `discord_rest` included. */
  DISCORD_MCP_DISABLED_TOOLS: toolNamesSchema,
  /** Exposes only tools that do not change anything, whatever the toolsets say. */
  DISCORD_MCP_READ_ONLY: flagSchema,
  /** Exposes `discord_rest`, which can send any request. */
  DISCORD_MCP_ENABLE_REST: flagSchema,
  /** Guild IDs tools may act on; unset allows every guild. */
  DISCORD_MCP_ALLOWED_GUILDS: snowflakeListSchema,
  /**
   * A JSON object of argument values the server sets for every tool that takes
   * them, such as `{"guild_id":"…"}`; those arguments are hidden from the tools.
   */
  DISCORD_MCP_FIXED_ARGUMENTS: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value === '') return undefined
      try {
        return JSON.parse(value) as unknown
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Expected a JSON object' })
        return z.NEVER
      }
    })
    .pipe(z.record(z.string(), z.unknown(), { error: 'Expected a JSON object' }).optional()),
  /** Channel, thread or category IDs tools may act on; unset allows every channel. */
  DISCORD_MCP_ALLOWED_CHANNELS: snowflakeListSchema,
  /**
   * Comma-separated mention types (`users`, `roles`, `everyone`) that messages
   * tools send may ping, or `none`; unset leaves mentions to Discord.
   */
  DISCORD_MCP_ALLOWED_MENTIONS: mentionTypesSchema,
  /**
   * How a person confirms destructive calls: `elicit` asks them through the
   * client, `flag` needs `confirm: true`, `off` sends them as they come.
   * Unset, HTTP servers ask and stdio servers do not.
   */
  DISCORD_MCP_CONFIRM: z.enum(['off', 'elicit', 'flag']).optional(),
  /** Confirms write calls too, not only destructive ones. */
  DISCORD_MCP_CONFIRM_WRITES: flagSchema,
  /** JSON Lines file that records every write or destructive tool call. */
  DISCORD_MCP_AUDIT_LOG: z.string().min(1).optional(),
  /** Records read tool calls in the audit log too. */
  DISCORD_MCP_AUDIT_READS: flagSchema,
  /** Bearer token that HTTP clients must send; required with `--http`. */
  DISCORD_MCP_HTTP_TOKEN: z
    .string()
    .min(32, 'Use a random token of at least 32 characters')
    .optional(),
  /** Hostnames the HTTP server accepts in the Host header; `--allowed-hosts` overrides it. */
  DISCORD_MCP_ALLOWED_HOSTS: HostListSchema.optional(),
  /** Allows user profiles, on top of `acceptUserTokenRisk` in the config. */
  DISCORD_MCP_ACCEPT_USER_TOKEN_RISK: flagSchema,
})

export type Settings = z.infer<typeof SettingsSchema>

/** Reads the settings, reporting every invalid variable in one readable message. */
export const parseSettings = (env: Record<string, string | undefined>) => {
  const result = SettingsSchema.safeParse(env)
  if (!result.success) throw new Error(`Invalid settings:\n${z.prettifyError(result.error)}`)
  return result.data
}
