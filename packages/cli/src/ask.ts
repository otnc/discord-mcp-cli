import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { questionOrCancel } from './question-or-cancel'

/**
 * Asks a question on stderr until `parse` accepts the answer, printing why it
 * refused each one. An empty answer becomes `defaultAnswer` when one is given.
 *
 * @example
 * const port = await ask('Port', (answer) => Number.parseInt(answer, 10), '3000')
 */
export const ask = async <T>(
  question: string,
  parse: (answer: string) => T,
  defaultAnswer?: string,
): Promise<T> => {
  const readline = createInterface({ input: process.stdin, output: process.stderr })
  const prompt = defaultAnswer === undefined ? `${question}: ` : `${question} [${defaultAnswer}]: `
  try {
    for (;;) {
      const answer = (await questionOrCancel(readline, prompt)).trim() || defaultAnswer || ''
      try {
        return parse(answer)
      } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      }
    }
  } finally {
    readline.close()
  }
}

/**
 * Asks for a credential like `ask` does, without echoing what is typed. Keep
 * the credential out of the messages `parse` throws, since they are printed.
 */
export const askHidden = async <T>(question: string, parse: (answer: string) => T): Promise<T> => {
  // With terminal on, readline echoes to its output; this one throws the echo away.
  const discard = new Writable({ write: (_chunk, _encoding, done) => done() })
  const readline = createInterface({ input: process.stdin, output: discard, terminal: true })
  try {
    for (;;) {
      process.stderr.write(`${question}: `)
      const answer = (await questionOrCancel(readline, '')).trim()
      process.stderr.write('\n')
      try {
        return parse(answer)
      } catch (error) {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      }
    }
  } finally {
    readline.close()
  }
}
