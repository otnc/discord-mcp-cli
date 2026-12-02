import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadConfig } from './load-config'

const INLINE_TOKEN = '{ "profiles": { "b": { "type": "bot", "token": "abc" } } }'
const ENV_TOKEN = '{ "profiles": { "b": { "type": "bot", "token": { "env": "T" } } } }'
const INLINE_WEBHOOK =
  '{ "profiles": { "w": { "type": "webhook", "url": "https://discord.com/api/webhooks/1/t" } } }'

describe('loadConfig', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'discord-mcp-cli-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  const writeConfig = async (text: string, mode: number) => {
    const path = join(dir, 'config.jsonc')
    await writeFile(path, text)
    await chmod(path, mode)
    return path
  }

  it('resolves to undefined when the file does not exist', async () => {
    await expect(loadConfig(join(dir, 'missing.jsonc'))).resolves.toBeUndefined()
  })

  it('parses an existing file', async () => {
    const config = await loadConfig(await writeConfig(ENV_TOKEN, 0o644))
    expect(config?.profiles.b).toMatchObject({ type: 'bot', apiVersion: 10 })
  })

  describe.skipIf(process.platform === 'win32')('file permissions', () => {
    it.each([
      ['an inline token', INLINE_TOKEN],
      ['an inline webhook URL', INLINE_WEBHOOK],
    ])('rejects %s readable by others', async (_, text) => {
      const path = await writeConfig(text, 0o644)
      await expect(loadConfig(path)).rejects.toThrow(`its mode is 644. Run: chmod 600 ${path}`)
    })

    it('rejects an inline token readable by the group', async () => {
      await expect(loadConfig(await writeConfig(INLINE_TOKEN, 0o640))).rejects.toThrow(
        /mode is 640/,
      )
    })

    it('accepts an inline token in a mode 600 file', async () => {
      await expect(loadConfig(await writeConfig(INLINE_TOKEN, 0o600))).resolves.toBeDefined()
    })

    it('accepts a world-readable file that only names environment variables', async () => {
      await expect(loadConfig(await writeConfig(ENV_TOKEN, 0o644))).resolves.toBeDefined()
    })
  })
})
