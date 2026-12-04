import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseConfig } from '@djsk/discord-mcp-cli-core'
import { runCommand } from 'citty'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ask, askHidden } from '../ask'
import { confirm } from '../confirm'
import { mainCommand } from '../main-command'

vi.mock('../ask', () => ({ ask: vi.fn(), askHidden: vi.fn() }))
vi.mock('../confirm', () => ({ confirm: vi.fn(async () => false) }))

const answer = (answers: Record<string, string>) =>
  (async (question: string, parse: (text: string) => unknown, defaultAnswer?: string) => {
    const key = Object.keys(answers).find((start) => question.startsWith(start))
    return parse(key === undefined ? (defaultAnswer ?? '') : (answers[key] ?? ''))
  }) as typeof ask

const ttyDescriptors = {
  stdin: Object.getOwnPropertyDescriptor(process.stdin, 'isTTY'),
  stderr: Object.getOwnPropertyDescriptor(process.stderr, 'isTTY'),
}
const setTerminal = (isTTY: boolean) => {
  Object.defineProperty(process.stdin, 'isTTY', { value: isTTY, configurable: true })
  Object.defineProperty(process.stderr, 'isTTY', { value: isTTY, configurable: true })
}

const dirs: string[] = []
const tempConfigPath = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'discord-cli-setup-'))
  dirs.push(dir)
  return join(dir, 'nested', 'config.jsonc')
}

const setup = async (...rawArgs: string[]) => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  await runCommand(mainCommand, { rawArgs: ['setup', ...rawArgs] })
  const output = {
    stdout: stdout.mock.calls.map(([text]) => String(text)).join(''),
    stderr: stderr.mock.calls.map(([text]) => String(text)).join(''),
  }
  stdout.mockRestore()
  stderr.mockRestore()
  return output
}

const readConfig = async (path: string) => parseConfig(await readFile(path, 'utf8'))

beforeEach(() => {
  setTerminal(false)
  process.exitCode = undefined
})

afterEach(async () => {
  for (const [stream, descriptor] of [
    [process.stdin, ttyDescriptors.stdin],
    [process.stderr, ttyDescriptors.stderr],
  ] as const) {
    if (descriptor === undefined) Reflect.deleteProperty(stream, 'isTTY')
    else Object.defineProperty(stream, 'isTTY', descriptor)
  }
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  process.exitCode = undefined
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('discord-cli setup without a terminal', () => {
  it('writes a new config from the options, with the profile as the default', async () => {
    const path = await tempConfigPath()
    const { stdout } = await setup(
      '--config',
      path,
      '--type',
      'bot',
      '--profile',
      'bot-main',
      '--token-env',
      'MY_BOT_TOKEN',
    )
    expect(process.exitCode).toBeUndefined()
    const config = await readConfig(path)
    expect(config.defaultProfile).toBe('bot-main')
    expect(config.profiles['bot-main']).toMatchObject({
      type: 'bot',
      token: { from: 'env', name: 'MY_BOT_TOKEN' },
    })
    expect(stdout).toContain('Set MY_BOT_TOKEN to the token')
    expect(stdout).toContain('discord-cli doctor\n')
  })

  it('names the missing option instead of asking, and writes nothing', async () => {
    const path = await tempConfigPath()
    const { stderr } = await setup('--config', path, '--type', 'bot', '--profile', 'bot-main')
    expect(stderr).toContain('Pass --token-env, or run discord-cli setup in a terminal')
    expect(process.exitCode).toBe(1)
    await expect(stat(path)).rejects.toThrow()
  })

  it('needs --accept-user-token-risk for a user profile, and records it', async () => {
    const path = await tempConfigPath()
    const userArgs = ['--config', path, '--type', 'user', '--profile', 'me', '--token-env', 'T']
    const refused = await setup(...userArgs)
    expect(refused.stderr).toContain('Pass --accept-user-token-risk')
    await expect(stat(path)).rejects.toThrow()

    process.exitCode = undefined
    await setup(...userArgs, '--accept-user-token-risk')
    expect((await readConfig(path)).acceptUserTokenRisk).toBe(true)
  })

  it('refuses to replace a profile without --replace', async () => {
    const path = await tempConfigPath()
    const args = ['--config', path, '--type', 'bot', '--profile', 'bot-main']
    await setup(...args, '--token-env', 'FIRST')
    const before = await readFile(path, 'utf8')

    const refused = await setup(...args, '--token-env', 'SECOND')
    expect(refused.stderr).toContain('Pass --replace')
    expect(await readFile(path, 'utf8')).toBe(before)

    process.exitCode = undefined
    await setup(...args, '--token-env', 'SECOND', '--replace')
    expect((await readConfig(path)).profiles['bot-main']).toMatchObject({
      token: { from: 'env', name: 'SECOND' },
    })
  })

  it('keeps the current default unless --default moves it', async () => {
    const path = await tempConfigPath()
    const add = (name: string, ...extra: string[]) =>
      setup('--config', path, '--type', 'bot', '--profile', name, '--token-env', 'T', ...extra)
    await add('first')
    const { stdout } = await add('second')
    expect((await readConfig(path)).defaultProfile).toBe('first')
    expect(stdout).toContain('discord-cli doctor --profile second')

    await add('third', '--default')
    expect((await readConfig(path)).defaultProfile).toBe('third')
  })

  it('checks a config that already exists before changing it', async () => {
    const path = await tempConfigPath()
    await setup('--config', path, '--type', 'bot', '--profile', 'a', '--token-env', 'T')
    await writeFile(path, '{ "profiles": { "a": { "type": "bot" } } }')
    const { stderr } = await setup(
      '--config',
      path,
      '--type',
      'bot',
      '--profile',
      'b',
      '--token-env',
      'T',
    )
    expect(stderr).toContain('Invalid config')
    expect(process.exitCode).toBe(1)
  })
})

describe('discord-cli setup in a terminal', () => {
  beforeEach(() => setTerminal(true))

  it('stores a credential typed at the hidden prompt in the config file', async () => {
    vi.mocked(ask).mockImplementation(answer({ 'Read the token': 'file' }))
    vi.mocked(askHidden).mockImplementation(async (_question, parse) => parse('typed-token'))
    const path = await tempConfigPath()
    await setup('--config', path, '--type', 'bot', '--profile', 'bot-main')
    expect(process.exitCode).toBeUndefined()
    expect((await readConfig(path)).profiles['bot-main']).toMatchObject({
      token: { from: 'inline', value: 'typed-token' },
    })
  })

  it('asks for every option left out, offering defaults', async () => {
    vi.mocked(ask).mockImplementation(answer({}))
    const path = await tempConfigPath()
    await setup('--config', path)
    expect(
      vi.mocked(ask).mock.calls.map(([question, , defaultAnswer]) => [question, defaultAnswer]),
    ).toEqual([
      ['Profile type (bot, user, webhook, oauth)', 'bot'],
      ['Profile name', 'bot-main'],
      [expect.stringContaining('Read the token from an environment variable'), 'env'],
      ['Environment variable', 'DISCORD_BOT_TOKEN'],
    ])
    expect((await readConfig(path)).profiles['bot-main']).toMatchObject({
      token: { from: 'env', name: 'DISCORD_BOT_TOKEN' },
    })
  })

  it('writes nothing when the user token risk is not accepted', async () => {
    vi.mocked(ask).mockImplementation(answer({ 'Profile type': 'user' }))
    const path = await tempConfigPath()
    const { stderr } = await setup('--config', path)
    expect(stderr).toContain("breaks Discord's Terms of Service")
    expect(vi.mocked(confirm)).toHaveBeenCalledOnce()
    expect(process.exitCode).toBe(1)
    await expect(stat(path)).rejects.toThrow()
  })

  it('asks before moving the default to the new profile', async () => {
    vi.mocked(ask).mockImplementation(answer({}))
    const path = await tempConfigPath()
    await setup('--config', path, '--profile', 'first')
    vi.mocked(confirm).mockResolvedValueOnce(true)
    await setup('--config', path, '--profile', 'second')
    expect(vi.mocked(confirm)).toHaveBeenCalledWith(
      'Make second the default profile instead of first?',
    )
    expect((await readConfig(path)).defaultProfile).toBe('second')
  })

  it.runIf(process.platform !== 'win32')(
    'makes a config that holds an inline credential readable only by its owner',
    async () => {
      vi.mocked(ask).mockImplementation(answer({ 'Read the token': 'file' }))
      vi.mocked(askHidden).mockImplementation(async (_question, parse) => parse('typed-token'))
      const path = await tempConfigPath()
      await setup('--config', path, '--type', 'bot', '--profile', 'a', '--token-env', 'T')
      const { chmod } = await import('node:fs/promises')
      await chmod(path, 0o644)
      await setup('--config', path, '--type', 'bot', '--profile', 'b')
      expect((await stat(path)).mode & 0o777).toBe(0o600)
    },
  )
})
