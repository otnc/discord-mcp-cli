import { z } from 'zod'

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

export const ProfileSchema = z.discriminatedUnion('type', [
  BotProfileSchema,
  UserProfileSchema,
  WebhookProfileSchema,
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
