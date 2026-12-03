import { z } from 'zod'

const HOSTNAME = /^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[0-9a-f:.]+\])$/

/**
 * Reads a comma-separated list of hostnames, as `--allowed-hosts` and
 * `DISCORD_MCP_ALLOWED_HOSTS` take it, into lowercase names, or `undefined`
 * when the list is empty. Ports are refused, since the Host check ignores them.
 */
export const HostListSchema = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(
    z.array(
      z
        .string()
        .regex(HOSTNAME, 'Expected hostnames without a port, such as mcp.example.com or [::1]'),
    ),
  )
  .transform((hosts) => (hosts.length === 0 ? undefined : hosts))
