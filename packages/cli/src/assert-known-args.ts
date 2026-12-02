import type { ArgsDef } from 'citty'

const toCamelCase = (name: string) =>
  name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())
const toKebabCase = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)

/**
 * Rejects options and positional arguments that a command does not define.
 * citty keeps unknown options instead of failing, so a mistyped safety flag
 * such as `--read-onyl` would otherwise be ignored without a word.
 *
 * @example
 * assertKnownArgs(args, restArgs) // throws 'Unknown option --read-onyl'
 */
export const assertKnownArgs = (args: Record<string, unknown> & { _: string[] }, defs: ArgsDef) => {
  const known = new Set(['_'])
  for (const [name, def] of Object.entries(defs)) {
    const aliases = 'alias' in def && def.alias !== undefined ? [def.alias].flat() : []
    for (const key of [name, ...aliases]) {
      known.add(key)
      known.add(toCamelCase(key))
      known.add(toKebabCase(key))
    }
  }
  const unknown = Object.keys(args).find((key) => !known.has(key))
  if (unknown !== undefined) {
    throw new Error(`Unknown option ${unknown.length === 1 ? '-' : '--'}${unknown}`)
  }

  const positionalCount = Object.values(defs).filter((def) => def.type === 'positional').length
  const extra = args._.slice(positionalCount)
  if (extra.length > 0) throw new Error(`Unexpected argument ${extra[0]}`)
}
