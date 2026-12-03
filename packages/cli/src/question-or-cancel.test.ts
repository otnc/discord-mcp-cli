import { createInterface } from 'node:readline/promises'
import { PassThrough, Writable } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { questionOrCancel } from './question-or-cancel'

const terminals: ReturnType<typeof createInterface>[] = []
const fakeTerminal = () => {
  const input = new PassThrough()
  const output = new Writable({ write: (_chunk, _encoding, done) => done() })
  const readline = createInterface({ input, output, terminal: true })
  terminals.push(readline)
  return { input, readline }
}

afterEach(() => {
  for (const readline of terminals.splice(0)) readline.close()
})

describe('questionOrCancel', () => {
  it('resolves with the line typed', async () => {
    const { input, readline } = fakeTerminal()
    const answer = questionOrCancel(readline, 'Name: ')
    input.write('bot-main\r')
    await expect(answer).resolves.toBe('bot-main')
  })

  it('rejects with Cancelled on Ctrl-C', async () => {
    const { input, readline } = fakeTerminal()
    const answer = questionOrCancel(readline, 'Name: ')
    input.write('\x03')
    await expect(answer).rejects.toThrow('Cancelled')
  })

  it('leaves no Ctrl-C handler behind once answered', async () => {
    const { input, readline } = fakeTerminal()
    const answer = questionOrCancel(readline, 'Name: ')
    input.write('x\r')
    await answer
    expect(readline.listenerCount('SIGINT')).toBe(0)
  })
})
