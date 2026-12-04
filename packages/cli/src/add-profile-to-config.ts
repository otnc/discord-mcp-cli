import { parseConfig } from '@djsk/discord-mcp-cli-core'
import { applyEdits, type JSONPath, modify } from 'jsonc-parser'

/** A credential as the config file spells it: inline, or the name of an environment variable. */
export type CredentialSource = string | { env: string }

export type NewProfile =
  | { type: 'bot' | 'user' | 'oauth'; token: CredentialSource }
  | { type: 'webhook'; url: CredentialSource }

export type AddProfileOptions = {
  name: string
  profile: NewProfile
  makeDefault: boolean
  acceptUserTokenRisk: boolean
}

/**
 * Adds a profile to the text of a config file, or replaces the one with the
 * same name, keeping the rest of the text and its comments. With no text it
 * starts a new file. `makeDefault` and `acceptUserTokenRisk` set those fields.
 *
 * Throws when the result is not a valid config, as `parseConfig` does.
 *
 * @example
 * addProfileToConfig(undefined, {
 *   name: 'bot-main',
 *   profile: { type: 'bot', token: { env: 'DISCORD_BOT_TOKEN' } },
 *   makeDefault: true,
 *   acceptUserTokenRisk: false,
 * })
 * // => '{\n  "defaultProfile": "bot-main",\n  "profiles": { ... }\n}\n'
 */
export const addProfileToConfig = (
  text: string | undefined,
  { name, profile, makeDefault, acceptUserTokenRisk }: AddProfileOptions,
) => {
  const changes: { path: JSONPath; value: unknown }[] = [
    ...(acceptUserTokenRisk ? [{ path: ['acceptUserTokenRisk'], value: true }] : []),
    ...(makeDefault ? [{ path: ['defaultProfile'], value: name }] : []),
    { path: ['profiles', name], value: profile },
  ]
  const updated = changes.reduce(
    (current, { path, value }) =>
      applyEdits(
        current,
        modify(current, path, value, {
          formattingOptions: { insertSpaces: true, tabSize: 2, eol: '\n' },
        }),
      ),
    text ?? '{}\n',
  )
  parseConfig(updated)
  return updated
}
