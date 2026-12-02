import { type ArgsDef, parseArgs } from 'citty'
import { describe, expect, it } from 'vitest'
import { assertKnownArgs } from './assert-known-args'

const defs = {
  method: { type: 'positional' },
  'read-only': { type: 'boolean' },
  yes: { type: 'boolean', alias: 'y' },
  tokenEnv: { type: 'string' },
} satisfies ArgsDef

const check = (argv: string[]) => () => assertKnownArgs(parseArgs(argv, defs), defs)

describe('assertKnownArgs', () => {
  it.each([
    ['kebab-case options', ['GET', '--read-only']],
    ['their camelCase spelling', ['GET', '--readOnly']],
    ['camelCase options in kebab-case', ['GET', '--token-env', 'X']],
    ['aliases', ['GET', '-y']],
    ['negated booleans', ['GET', '--no-yes']],
  ])('accepts %s', (_, argv) => {
    expect(check(argv)).not.toThrow()
  })

  it.each([
    ['a mistyped long option', ['GET', '--read-onyl'], 'Unknown option --read-onyl'],
    ['an unknown short option', ['GET', '-x'], 'Unknown option -x'],
    ['an extra positional argument', ['GET', '/users/@me'], 'Unexpected argument /users/@me'],
  ])('rejects %s', (_, argv, message) => {
    expect(check(argv)).toThrow(message)
  })
})
