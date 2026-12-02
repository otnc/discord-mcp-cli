import { mkdtemp, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAuditLog } from './create-audit-log'

const tempPath = async () => join(await mkdtemp(join(tmpdir(), 'audit-')), 'audit.jsonl')

describe('createAuditLog', () => {
  it('appends one JSON line per entry, with the time first', async () => {
    const path = await tempPath()
    const log = createAuditLog(path, { now: () => new Date('2026-01-01T00:00:00Z') })
    await log.record({ tool: 'discord_send_message', outcome: 'ok' })
    await log.record({ tool: 'discord_delete_message', outcome: 'error', error: 'Missing Access' })
    const lines = (await readFile(path, 'utf8')).trimEnd().split('\n')
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      { time: '2026-01-01T00:00:00.000Z', tool: 'discord_send_message', outcome: 'ok' },
      {
        time: '2026-01-01T00:00:00.000Z',
        tool: 'discord_delete_message',
        outcome: 'error',
        error: 'Missing Access',
      },
    ])
    expect(Object.keys(JSON.parse(lines[0]))[0]).toBe('time')
  })

  it.skipIf(process.platform === 'win32')(
    'creates the file readable by its owner only',
    async () => {
      const path = await tempPath()
      await createAuditLog(path).record({ tool: 'x' })
      expect((await stat(path)).mode & 0o777).toBe(0o600)
    },
  )

  it('rejects when the file cannot be written', async () => {
    const path = join(await tempPath(), 'missing-dir', 'audit.jsonl')
    await expect(createAuditLog(path).record({ tool: 'x' })).rejects.toThrow(/ENOENT/)
  })
})
