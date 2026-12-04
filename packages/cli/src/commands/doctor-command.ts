import type { ArgsDef, ParsedArgs } from 'citty'
import { z } from 'zod'
import { connect, loadCliConfig } from '../connect'
import { connectionArgs } from '../connection-args'
import { defineCliCommand } from '../define-cli-command'

const doctorArgs = {
  json: { type: 'boolean', description: 'Print the checks as JSON' },
  ...connectionArgs,
} as const satisfies ArgsDef

const IdentitySchema = z.object({
  id: z.string(),
  username: z.string().optional(),
  name: z.string().optional(),
})

const AuthorizationSchema = z.object({
  application: z.object({ id: z.string(), name: z.string() }),
  scopes: z.array(z.string()),
  expires: z.string(),
})

type Check = { name: string; ok: boolean; detail: string }

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))

const runChecks = async (args: ParsedArgs<typeof doctorArgs>) => {
  const checks: Check[] = []
  const loaded = await loadCliConfig(args).then(
    (result) => {
      checks.push({
        name: 'config',
        ok: true,
        detail: result.config
          ? `${result.configPath} (${Object.keys(result.config.profiles).length} profiles)`
          : `${result.configPath} (not found; using options and environment only)`,
      })
      return result
    },
    (error: unknown) => {
      checks.push({ name: 'config', ok: false, detail: errorMessage(error) })
      return undefined
    },
  )
  if (!loaded) return checks

  const connection = await connect(args, loaded.config).then(
    (result) => {
      checks.push({
        name: 'profile',
        ok: true,
        detail: `${result.profileName} (${result.profileType})`,
      })
      return result
    },
    (error: unknown) => {
      checks.push({ name: 'profile', ok: false, detail: errorMessage(error) })
      return undefined
    },
  )
  if (!connection) return checks

  const describeIdentity = async () => {
    switch (connection.profileType) {
      case 'bot':
      case 'user': {
        const user = IdentitySchema.parse(await connection.rest.request('GET', '/users/@me'))
        return `authenticated as ${user.username ?? 'unknown'} (${user.id})`
      }
      // A webhook token can only read its own webhook.
      case 'webhook': {
        const webhook = IdentitySchema.parse(await connection.rest.request('GET', ''))
        return `authenticated as ${webhook.name ?? 'unknown'} (${webhook.id})`
      }
      // /users/@me needs the identify scope; /oauth2/@me works with any scope.
      case 'oauth': {
        const { application, scopes, expires } = AuthorizationSchema.parse(
          await connection.rest.request('GET', '/oauth2/@me'),
        )
        return `authorized for ${application.name} (${application.id}) with ${scopes.join(' ')}, until ${expires}`
      }
    }
  }
  await describeIdentity().then(
    (detail) => {
      checks.push({ name: 'discord', ok: true, detail })
    },
    (error: unknown) => {
      checks.push({ name: 'discord', ok: false, detail: errorMessage(error) })
    },
  )
  return checks
}

export const doctorCommand = defineCliCommand({
  meta: {
    name: 'doctor',
    description: 'Check the config file, the selected profile and the connection to Discord',
  },
  args: doctorArgs,
  run: async (args) => {
    const checks = await runChecks(args)
    if (args.json) {
      process.stdout.write(`${JSON.stringify({ checks }, null, 2)}\n`)
    } else {
      for (const check of checks) {
        process.stdout.write(`${check.ok ? 'ok  ' : 'FAIL'}  ${check.name}: ${check.detail}\n`)
      }
    }
    if (checks.some((check) => !check.ok)) process.exitCode = 1
  },
})
