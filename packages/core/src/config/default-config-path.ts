import { posix, win32 } from 'node:path'

export type DefaultConfigPathOptions = {
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
  homeDir: string
}

/**
 * Locates the config file when no path is given on the command line:
 * `DISCORD_MCP_CLI_CONFIG`, then `%APPDATA%` on Windows or `$XDG_CONFIG_HOME`
 * elsewhere, falling back to the platform's usual directory under the home.
 *
 * @example
 * defaultConfigPath({ env: process.env, platform: process.platform, homeDir: os.homedir() })
 * // => '/home/me/.config/discord-mcp-cli/config.jsonc'
 */
export const defaultConfigPath = ({ env, platform, homeDir }: DefaultConfigPathOptions) => {
  if (env.DISCORD_MCP_CLI_CONFIG) return env.DISCORD_MCP_CLI_CONFIG
  const path = platform === 'win32' ? win32 : posix
  // Empty values count as unset, as the XDG Base Directory spec requires.
  const configHome =
    platform === 'win32'
      ? env.APPDATA || path.join(homeDir, 'AppData', 'Roaming')
      : env.XDG_CONFIG_HOME || path.join(homeDir, '.config')
  return path.join(configHome, 'discord-mcp-cli', 'config.jsonc')
}
