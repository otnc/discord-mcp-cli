import { readFile, stat } from 'node:fs/promises'
import { parseConfig } from './parse-config'

const readConfigText = async (path: string) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/**
 * Reads and validates the config file at `path`. Resolves to `undefined` when
 * the file does not exist, so callers can fall back to flags and environment
 * variables.
 *
 * On platforms other than Windows, a file that holds an inline token or webhook
 * URL must not be readable by group or others (mode 600); otherwise this
 * rejects. Windows does not expose those permission bits, so it is not checked.
 *
 * @example
 * const config = await loadConfig(defaultConfigPath({ env, platform, homeDir }))
 */
export const loadConfig = async (path: string) => {
  const text = await readConfigText(path)
  if (text === undefined) return undefined
  const config = parseConfig(text)

  const holdsInlineSecret = Object.values(config.profiles).some(
    (profile) => (profile.type === 'webhook' ? profile.url : profile.token).from === 'inline',
  )
  if (holdsInlineSecret && process.platform !== 'win32') {
    const { mode } = await stat(path)
    if ((mode & 0o077) !== 0) {
      const octal = (mode & 0o777).toString(8)
      throw new Error(
        `${path} holds an inline credential but its mode is ${octal}. Run: chmod 600 ${path}`,
      )
    }
  }
  return config
}
