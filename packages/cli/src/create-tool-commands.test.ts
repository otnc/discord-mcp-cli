import { join } from 'node:path'
import { allTools } from '@djsk/discord-mcp-cli-core'
import { runCommand } from 'citty'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createToolCommands } from './create-tool-commands'
import { mainCommand } from './main-command'

const CHANNEL = '123456789012345678'
const commands = createToolCommands(allTools)

const fetchMock = vi.fn(
  async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify({ id: '9', author: { username: 'bot' }, content: 'hi' }), {
      headers: { 'content-type': 'application/json' },
    }),
)

const run = async (...rawArgs: string[]) => {
  const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  await runCommand(mainCommand, { rawArgs: [...rawArgs, '--token', 'test-token'] })
  return {
    stdout: stdout.mock.calls.map(([text]) => String(text)).join(''),
    stderr: stderr.mock.calls.map(([text]) => String(text)).join(''),
  }
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('DISCORD_MCP_CLI_CONFIG', join(import.meta.dirname, 'no-such-config.jsonc'))
  process.exitCode = undefined
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  fetchMock.mockClear()
  process.exitCode = undefined
})

describe('createToolCommands', () => {
  it('groups one command per tool under its noun, beside the built-in commands', () => {
    expect(Object.keys(commands.message?.subCommands ?? {})).toEqual(
      expect.arrayContaining(['send', 'list', 'get', 'edit', 'delete', 'search']),
    )
    const builtIn = ['rest', 'doctor', 'mcp', 'serve', 'setup']
    expect(Object.keys(commands).filter((noun) => builtIn.includes(noun))).toEqual([])
  })

  it('sends the tool request and prints a line for a person', async () => {
    const { stdout, stderr } = await run(
      'message',
      'send',
      '--channel-id',
      CHANNEL,
      '--content',
      'hi',
    )
    expect(stderr).toBe('')
    expect(stdout).toBe('9  bot: hi\n')
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(String(url)).toBe(`https://discord.com/api/v10/channels/${CHANNEL}/messages`)
    expect(init?.method).toBe('POST')
  })

  it('prints the full result with --json', async () => {
    const { stdout } = await run('channel', 'get', '--channel-id', CHANNEL, '--json')
    expect(JSON.parse(stdout)).toEqual({ id: '9', author: { username: 'bot' }, content: 'hi' })
  })

  it('refuses a destructive tool without --yes when nobody can answer, before any request', async () => {
    const { stderr } = await run(
      'message',
      'delete',
      '--channel-id',
      CHANNEL,
      '--message-id',
      CHANNEL,
    )
    expect(stderr).toBe(
      'discord-cli: message delete needs --yes when discord-cli is not run interactively\n',
    )
    expect(process.exitCode).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('asks before a tool that needs confirmation, even when it is not destructive', async () => {
    const { stderr } = await run('gift', 'redeem', '--gift-code', 'abcdefgh12345678')
    expect(stderr).toBe(
      'discord-cli: gift redeem needs --yes when discord-cli is not run interactively\n',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    ['a write', ['message', 'send', '--channel-id', CHANNEL, '--content', 'hi']],
    [
      'a destructive',
      ['message', 'delete', '--channel-id', CHANNEL, '--message-id', CHANNEL, '--yes'],
    ],
  ])('refuses %s tool with --read-only, before any request', async (_, args) => {
    const { stderr } = await run(...args, '--read-only')
    expect(stderr).toBe(
      `discord-cli: ${args[0]} ${args[1]} changes Discord, which --read-only refuses
`,
    )
    expect(process.exitCode).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('runs a read tool with --read-only', async () => {
    await run('channel', 'get', '--channel-id', CHANNEL, '--read-only')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET')
  })

  it('runs a destructive tool with --yes', async () => {
    await run('message', 'delete', '--channel-id', CHANNEL, '--message-id', CHANNEL, '--yes')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('DELETE')
  })

  it('leaves out boolean options that were not given, so they change nothing', async () => {
    await run(
      'voice',
      'edit-member',
      '--guild-id',
      CHANNEL,
      '--user-id',
      CHANNEL,
      '--channel-id',
      CHANNEL,
    )
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ channel_id: CHANNEL })
    fetchMock.mockClear()
    await run('voice', 'edit-member', '--guild-id', CHANNEL, '--user-id', CHANNEL, '--no-mute')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ mute: false })
  })

  it('reports invalid options by name, before any request', async () => {
    const { stderr } = await run('message', 'list', '--channel-id', 'general')
    expect(stderr).toMatch(/^discord-cli: --channel-id: /)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a tool that does not work with the profile type', async () => {
    const { stderr } = await run('webhook', 'get')
    expect(stderr).toBe(
      'discord-cli: webhook get does not work with the bot profile --token. It needs a webhook profile.\n',
    )
  })
})
