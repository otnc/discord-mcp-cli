import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { createTargetGuard } from '@djsk/discord-mcp-cli-core'
import type { ArgsDef } from 'citty'
import { confirm } from '../confirm'
import { connect, loadCliConfig } from '../connect'
import { connectionArgs } from '../connection-args'
import { defineCliCommand } from '../define-cli-command'
import { parseQuery } from '../parse-query'

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

const restArgs = {
  method: {
    type: 'positional',
    required: true,
    valueHint: 'METHOD',
    description: 'GET, POST, PUT, PATCH or DELETE',
  },
  path: {
    type: 'positional',
    required: true,
    valueHint: 'PATH',
    description:
      'Path relative to the API base, such as /users/@me ("" executes a webhook profile\'s webhook)',
  },
  query: {
    type: 'string',
    alias: 'q',
    valueHint: 'query',
    description: 'Query string, such as "limit=50&before=123"',
  },
  body: {
    type: 'string',
    alias: 'd',
    valueHint: 'json',
    description: 'JSON body, or @path to read it from a file',
  },
  file: {
    type: 'string',
    alias: 'f',
    valueHint: 'path',
    description: 'File to attach as files[0]; the body is sent as payload_json',
  },
  reason: { type: 'string', valueHint: 'text', description: 'Reason for the guild audit log' },
  yes: { type: 'boolean', alias: 'y', description: 'Send DELETE without asking' },
  'read-only': { type: 'boolean', description: 'Refuse every method except GET' },
  ...connectionArgs,
} as const satisfies ArgsDef

const readJsonBody = async (text: string) => {
  const json = text.startsWith('@') ? await readFile(text.slice(1), 'utf8') : text
  try {
    return JSON.parse(json) as unknown
  } catch (error) {
    throw new Error(`--body is not valid JSON: ${(error as Error).message}`)
  }
}

const confirmDelete = async (path: string) => {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error('DELETE needs --yes when discord-cli is not run interactively')
  }
  if (!(await confirm(`Send DELETE ${path}?`))) throw new Error('Cancelled')
}

export const restCommand = defineCliCommand({
  meta: {
    name: 'rest',
    description: 'Send any request to the Discord REST API and print the response as JSON',
  },
  args: restArgs,
  run: async (args) => {
    const method = args.method.toUpperCase()
    if (!METHODS.includes(method)) {
      throw new Error(`Unknown method ${args.method}. Use one of ${METHODS.join(', ')}`)
    }
    if (args['read-only'] && method !== 'GET') {
      throw new Error(`${method} is not allowed with --read-only`)
    }
    const body = args.body === undefined ? undefined : await readJsonBody(args.body)
    const files =
      args.file === undefined
        ? undefined
        : [{ name: basename(args.file), data: new Blob([await readFile(args.file)]) }]
    if (method === 'DELETE' && !args.yes) await confirmDelete(args.path)

    const { config } = await loadCliConfig(args)
    const { rest, profileType } = await connect(args, config)
    // A webhook only reaches its own channel, so its paths carry no target to check.
    if (profileType !== 'webhook') {
      await createTargetGuard({
        guilds: config?.allowedGuilds,
        channels: config?.allowedChannels,
      }).checkPath(rest, args.path)
    }
    const result = await rest.request(method, args.path, {
      query: args.query === undefined ? undefined : parseQuery(args.query),
      body,
      files,
      reason: args.reason,
    })
    if (result === undefined) return
    process.stdout.write(
      typeof result === 'string' ? `${result}\n` : `${JSON.stringify(result, null, 2)}\n`,
    )
  },
})
