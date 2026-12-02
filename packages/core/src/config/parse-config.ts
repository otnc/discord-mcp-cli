import { type ParseError, parse, printParseErrorCode } from 'jsonc-parser'
import { z } from 'zod'
import { ConfigSchema } from './config-schema'

const lineAndColumn = (text: string, offset: number) => {
  const lines = text.slice(0, offset).split('\n')
  return `${lines.length}:${(lines.at(-1)?.length ?? 0) + 1}`
}

/**
 * Parses the text of a JSONC config file (comments and trailing commas allowed)
 * and validates it, filling in default API and gateway versions per profile type.
 *
 * Throws when the text is not valid JSONC or does not match the schema. The
 * message never echoes field values, so an inline token cannot leak through it.
 *
 * @example
 * const config = parseConfig(await readFile(path, 'utf8'))
 * config.profiles['bot-main']
 * // => { type: 'bot', token: { from: 'env', name: 'DISCORD_BOT_TOKEN' }, apiVersion: 10, ... }
 */
export const parseConfig = (text: string) => {
  const syntaxErrors: ParseError[] = []
  const data: unknown = parse(text, syntaxErrors, { allowTrailingComma: true })
  if (syntaxErrors.length > 0) {
    const details = syntaxErrors
      .map((error) => `${printParseErrorCode(error.error)} at ${lineAndColumn(text, error.offset)}`)
      .join(', ')
    throw new Error(`Config is not valid JSONC: ${details}`)
  }

  const result = ConfigSchema.safeParse(data)
  if (!result.success) {
    throw new Error(`Invalid config:\n${z.prettifyError(result.error)}`, { cause: result.error })
  }
  return result.data
}
