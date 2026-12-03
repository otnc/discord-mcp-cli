import {
  DiscordApiError,
  NoProfileSelectedError,
  UserTokenRiskNotAcceptedError,
} from '@djsk/discord-mcp-cli-core'
import { type ArgsDef, type CommandMeta, defineCommand, type ParsedArgs } from 'citty'
import { assertKnownArgs } from './assert-known-args'

const describeError = (error: unknown) => {
  if (!(error instanceof Error)) return String(error)
  if (error instanceof NoProfileSelectedError) {
    return `${error.message} Pass --profile, --token or --token-env.`
  }
  if (error instanceof UserTokenRiskNotAcceptedError) {
    return `${error.message} To use it anyway, set "acceptUserTokenRisk": true in the config or pass --accept-user-token-risk.`
  }
  if (error instanceof DiscordApiError && error.errors !== undefined) {
    return `${error.message}\n${JSON.stringify(error.errors, null, 2)}`
  }
  return error.message
}

/**
 * Defines a command whose `run` is the CLI's error boundary: unknown options
 * are rejected, and a failure prints one line to stderr and sets exit code 1
 * instead of a stack trace. `process.exit` is avoided so piped output is not
 * cut off.
 */
export const defineCliCommand = <const T extends ArgsDef>(definition: {
  meta: CommandMeta
  args: T
  run: (args: ParsedArgs<T>) => Promise<void>
}) =>
  defineCommand({
    meta: definition.meta,
    args: definition.args,
    run: async ({ args }) => {
      try {
        assertKnownArgs(args, definition.args)
        await definition.run(args)
      } catch (error) {
        process.stderr.write(`discord-cli: ${describeError(error)}\n`)
        process.exitCode = 1
      }
    },
  })
