import { z } from 'zod'
import { MENTION_TYPES, type MentionType } from '../rest/limit-mentions'

/** A credential written inline, or read from the named environment variable. */
export const SecretSourceSchema = z.union([
  z
    .string()
    .min(1)
    .transform((value) => ({ from: 'inline' as const, value })),
  z
    .strictObject({ env: z.string().min(1) })
    .transform(({ env }) => ({ from: 'env' as const, name: env })),
])

const idSetSchema = (what: string) =>
  z
    .array(z.string().regex(/^\d{17,20}$/, `Expected ${what} IDs`))
    .min(1)
    .transform((ids): ReadonlySet<string> => new Set(ids))
    .optional()

const versionSchema = (defaultVersion: number) => z.int().positive().default(defaultVersion)

export const BotProfileSchema = z.strictObject({
  type: z.literal('bot'),
  token: SecretSourceSchema,
  apiVersion: versionSchema(10),
  gatewayVersion: versionSchema(10),
})

export const UserProfileSchema = z.strictObject({
  type: z.literal('user'),
  token: SecretSourceSchema,
  apiVersion: versionSchema(9),
  gatewayVersion: versionSchema(9),
})

export const WebhookProfileSchema = z.strictObject({
  type: z.literal('webhook'),
  url: SecretSourceSchema,
})

/** An OAuth2 access token, sent as `Authorization: Bearer`. It cannot connect to the Gateway. */
export const OAuthProfileSchema = z.strictObject({
  type: z.literal('oauth'),
  token: SecretSourceSchema,
  apiVersion: versionSchema(10),
})

export const ProfileSchema = z.discriminatedUnion('type', [
  BotProfileSchema,
  UserProfileSchema,
  WebhookProfileSchema,
  OAuthProfileSchema,
])

export const ConfigSchema = z
  .strictObject({
    $schema: z.string().optional(),
    defaultProfile: z.string().optional(),
    /**
     * Automating a user account breaks Discord's Terms of Service and can get
     * it banned. User profiles stay unusable until this is set to true.
     */
    acceptUserTokenRisk: z.boolean().default(false),
    /** Guilds the MCP tools and `discord-cli rest` may act on; unset allows every guild. */
    allowedGuilds: idSetSchema('guild'),
    /** Channels they may act on, with their threads and, for a category, its channels. */
    allowedChannels: idSetSchema('channel'),
    /**
     * Mention types that messages the MCP tools and `discord-cli` send may ping,
     * such as ["users"]; [] pings nobody. Unset leaves mentions to Discord.
     */
    allowedMentions: z
      .array(z.enum(MENTION_TYPES))
      .transform((types): ReadonlySet<MentionType> => new Set(types))
      .optional(),
    profiles: z.record(z.string().min(1), ProfileSchema).default({}),
  })
  .refine(
    (config) =>
      config.defaultProfile === undefined || Object.hasOwn(config.profiles, config.defaultProfile),
    { message: 'defaultProfile must name a profile in profiles', path: ['defaultProfile'] },
  )

export type SecretSource = z.infer<typeof SecretSourceSchema>
export type Config = z.infer<typeof ConfigSchema>
export type Profile = Config['profiles'][string]
