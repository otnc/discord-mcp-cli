import { appendFile } from 'node:fs/promises'

export type AuditLogOptions = {
  now?: () => Date
}

/**
 * Appends what was done to a JSON Lines file, one object per line with its
 * `time` first. A new file is created with mode 600, since entries can quote
 * message content. Callers must leave credentials out of the entries.
 *
 * @example
 * const audit = createAuditLog('/var/log/discord-mcp.jsonl')
 * await audit.record({ tool: 'discord_delete_message', profile: 'bot-main', outcome: 'ok' })
 */
export const createAuditLog = (path: string, { now = () => new Date() }: AuditLogOptions = {}) => {
  const record = (entry: Record<string, unknown>) =>
    appendFile(path, `${JSON.stringify({ time: now().toISOString(), ...entry })}\n`, {
      mode: 0o600,
    })
  return { record }
}

export type AuditLog = ReturnType<typeof createAuditLog>
