import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openGatewayStoreWriter } from './open-gateway-store'

// Windows has no POSIX file modes to check.
describe.skipIf(process.platform === 'win32')('openGatewayStoreWriter', () => {
  const modeOf = (path: string) => statSync(path).mode & 0o777

  it.each([
    ['a new store', () => undefined],
    [
      'a store an earlier version left readable by others',
      (path: string) => {
        writeFileSync(path, '')
        chmodSync(path, 0o644)
      },
    ],
  ])('lets only the owner read %s and its WAL file', (_, prepare) => {
    const path = join(mkdtempSync(join(tmpdir(), 'gateway-store-')), 'main.sqlite')
    prepare(path)
    const { close } = openGatewayStoreWriter(path)
    try {
      expect(modeOf(path)).toBe(0o600)
      expect(modeOf(`${path}-wal`)).toBe(0o600)
    } finally {
      close()
      rmSync(join(path, '..'), { recursive: true, force: true })
    }
  })
})
