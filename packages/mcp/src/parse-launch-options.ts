import { parseArgs } from 'node:util'
import { z } from 'zod'

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])

const LaunchOptionsSchema = z.object({
  http: z.boolean().default(false),
  host: z.string().min(1).default('127.0.0.1'),
  port: z.coerce.number().int().min(1).max(65535).default(3000),
})

/**
 * Reads the command line of `discord-mcp`: stdio by default, or Streamable
 * HTTP with `--http`, bound to `--host` (127.0.0.1) and `--port` (3000).
 * Unknown options are refused.
 *
 * @example
 * parseLaunchOptions(['--http', '--port', '8080'])
 * // => { http: true, host: '127.0.0.1', port: 8080, loopback: true }
 */
export const parseLaunchOptions = (args: readonly string[]) => {
  const { values } = parseArgs({
    args: [...args],
    options: {
      http: { type: 'boolean' },
      host: { type: 'string' },
      port: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  })
  const result = LaunchOptionsSchema.safeParse(values)
  if (!result.success) throw new Error(`Invalid options:\n${z.prettifyError(result.error)}`)
  return { ...result.data, loopback: LOOPBACK_HOSTS.has(result.data.host) }
}
