import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname } from 'node:path'
import { defaultConfigPath, parseConfig, parseWebhookUrl } from '@djsk/discord-mcp-cli-core'
import type { ArgsDef } from 'citty'
import {
  addProfileToConfig,
  type CredentialSource,
  type NewProfile,
} from '../add-profile-to-config'
import { ask, askHidden } from '../ask'
import { confirm } from '../confirm'
import { defineCliCommand } from '../define-cli-command'

const PROFILE_TYPES = ['bot', 'user', 'webhook', 'oauth'] as const
type ProfileType = (typeof PROFILE_TYPES)[number]

const setupArgs = {
  config: {
    type: 'string',
    valueHint: 'path',
    description:
      'Config file to write (default: $DISCORD_MCP_CLI_CONFIG, else discord-mcp-cli/config.jsonc in the user config directory)',
  },
  profile: {
    type: 'string',
    alias: 'p',
    valueHint: 'name',
    description: 'Name of the profile to add',
  },
  type: {
    type: 'enum',
    options: [...PROFILE_TYPES],
    description:
      'What the profile holds: a bot or user token, a webhook URL, or an OAuth2 access token (oauth)',
  },
  'token-env': {
    type: 'string',
    valueHint: 'name',
    description:
      'Environment variable that holds the token or webhook URL. Without it, setup asks whether to store the credential in the config file instead',
  },
  default: {
    type: 'boolean',
    description: 'Make the profile the default one; --no-default keeps the current default',
  },
  replace: { type: 'boolean', description: 'Replace a profile that has the same name' },
  'accept-user-token-risk': {
    type: 'boolean',
    description:
      "Allow user profiles in this config. Automating a user account breaks Discord's Terms of Service and can get it banned",
  },
} as const satisfies ArgsDef

const USER_TOKEN_WARNING = `A user profile automates your own Discord account. That breaks Discord's Terms of Service and can get the account banned. Discord may also ask for CAPTCHAs, which only you can solve in the official client.\n`

const DEFAULT_ENV_NAMES = {
  bot: 'DISCORD_BOT_TOKEN',
  user: 'DISCORD_USER_TOKEN',
  webhook: 'DISCORD_WEBHOOK_URL',
  oauth: 'DISCORD_OAUTH_TOKEN',
} as const satisfies Record<ProfileType, string>

const parseProfileType = (answer: string) => {
  const type = PROFILE_TYPES.find((name) => name === answer)
  if (type === undefined) throw new Error(`Answer one of ${PROFILE_TYPES.join(', ')}.`)
  return type
}

const parseProfileName = (answer: string) => {
  if (!/^[\w.-]+$/.test(answer)) {
    throw new Error('Use letters, digits, dots, hyphens and underscores for the profile name.')
  }
  return answer
}

const parseEnvName = (answer: string) => {
  if (!/^[A-Za-z_]\w*$/.test(answer)) {
    throw new Error('Use letters, digits and underscores for the variable name.')
  }
  return answer
}

const parseStorage = (answer: string) => {
  if (answer !== 'env' && answer !== 'file') throw new Error('Answer env or file.')
  return answer
}

const readConfigText = async (path: string) => {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

export const setupCommand = defineCliCommand({
  meta: {
    name: 'setup',
    description:
      'Add a profile to the config file, asking for what the options leave out. Credentials are typed at a hidden prompt, never passed as options.',
  },
  args: setupArgs,
  run: async (args) => {
    const interactive = process.stdin.isTTY === true && process.stderr.isTTY === true
    const askFor = <T>(option: string, question: () => Promise<T>) => {
      if (!interactive) {
        throw new Error(`Pass ${option}, or run discord-cli setup in a terminal to be asked.`)
      }
      return question()
    }

    const configPath =
      args.config ??
      defaultConfigPath({ env: process.env, platform: process.platform, homeDir: homedir() })
    const text = await readConfigText(configPath)
    const config = text === undefined ? undefined : parseConfig(text)

    const type =
      args.type === undefined
        ? await askFor('--type', () =>
            ask(`Profile type (${PROFILE_TYPES.join(', ')})`, parseProfileType, 'bot'),
          )
        : parseProfileType(args.type)

    const acceptUserTokenRisk = type === 'user' && config?.acceptUserTokenRisk !== true
    if (acceptUserTokenRisk && !args['accept-user-token-risk']) {
      const accepted = await askFor('--accept-user-token-risk', () => {
        process.stderr.write(USER_TOKEN_WARNING)
        return confirm('Allow user profiles in this config anyway?')
      })
      if (!accepted) throw new Error('Cancelled; nothing was written.')
    }

    const name =
      args.profile === undefined
        ? await askFor('--profile', () => ask('Profile name', parseProfileName, `${type}-main`))
        : parseProfileName(args.profile)
    if (config !== undefined && Object.hasOwn(config.profiles, name) && !args.replace) {
      const replace = await askFor('--replace', () =>
        confirm(`${configPath} already has a profile named ${name}. Replace it?`),
      )
      if (!replace) throw new Error('Cancelled; nothing was written.')
    }

    const what = type === 'webhook' ? 'webhook URL' : 'token'
    const storage =
      args['token-env'] === undefined
        ? await askFor('--token-env', () =>
            ask(
              `Read the ${what} from an environment variable (env), or store it in the config file (file)?`,
              parseStorage,
              'env',
            ),
          )
        : 'env'
    const envName =
      storage === 'file'
        ? undefined
        : args['token-env'] === undefined
          ? await ask('Environment variable', parseEnvName, DEFAULT_ENV_NAMES[type])
          : parseEnvName(args['token-env'])
    const credential: CredentialSource =
      envName !== undefined
        ? { env: envName }
        : await askHidden(
            type === 'webhook' ? 'Webhook URL (hidden)' : 'Token (hidden)',
            (answer) => {
              if (type === 'webhook') parseWebhookUrl(answer)
              else if (answer === '') throw new Error('Type the token.')
              return answer
            },
          )
    const profile: NewProfile =
      type === 'webhook' ? { type, url: credential } : { type, token: credential }

    const makeDefault =
      args.default ??
      (config?.defaultProfile === undefined || config.defaultProfile === name
        ? true
        : interactive &&
          (await confirm(`Make ${name} the default profile instead of ${config.defaultProfile}?`)))

    const updated = addProfileToConfig(text, { name, profile, makeDefault, acceptUserTokenRisk })
    await mkdir(dirname(configPath), { recursive: true })
    await writeFile(configPath, updated, { mode: 0o600 })
    // A new file is created with mode 600, but an existing one keeps its mode,
    // and the config loader refuses an inline credential others can read.
    if (envName === undefined && process.platform !== 'win32') await chmod(configPath, 0o600)

    process.stdout.write(`Wrote profile ${name} to ${configPath}.\n`)
    if (envName !== undefined && process.env[envName] === undefined) {
      process.stdout.write(`Set ${envName} to the ${what} before using the profile.\n`)
    }
    const profileOption = makeDefault ? '' : ` --profile ${name}`
    process.stdout.write(
      `Next, check it with: discord-cli doctor${profileOption}\nThen add the MCP server to a client with: discord-cli mcp print-config --client <client>${profileOption}\n`,
    )
  },
})
