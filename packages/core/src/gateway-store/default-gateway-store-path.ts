import { posix, win32 } from 'node:path'

export type DefaultGatewayStorePathOptions = {
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
  homeDir: string
  profileName: string
}

/**
 * Locates a profile's Gateway store: one SQLite file per profile under
 * `%LOCALAPPDATA%` on Windows or `$XDG_STATE_HOME` elsewhere, falling back to
 * the platform's usual directory under the home. The daemon writes it and the
 * tools read it, so both find it from the profile name alone.
 *
 * @example
 * defaultGatewayStorePath({ env: process.env, platform: 'linux', homeDir: '/home/me', profileName: 'bot-main' })
 * // => '/home/me/.local/state/discord-mcp-cli/gateway/bot-main.sqlite'
 */
export const defaultGatewayStorePath = ({
  env,
  platform,
  homeDir,
  profileName,
}: DefaultGatewayStorePathOptions) => {
  const path = platform === 'win32' ? win32 : posix
  // Empty values count as unset, as the XDG Base Directory spec requires.
  const stateHome =
    platform === 'win32'
      ? env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local')
      : env.XDG_STATE_HOME || path.join(homeDir, '.local', 'state')
  return path.join(
    stateHome,
    'discord-mcp-cli',
    'gateway',
    `${encodeURIComponent(profileName)}.sqlite`,
  )
}
