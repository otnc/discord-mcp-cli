import { createInterface } from 'node:readline/promises'

/** Asks a yes/no question on stderr, so stdout stays clean for the command's output. */
export const confirm = async (question: string) => {
  const readline = createInterface({ input: process.stdin, output: process.stderr })
  try {
    const answer = await readline.question(`${question} [y/N] `)
    return /^y(?:es)?$/i.test(answer.trim())
  } finally {
    readline.close()
  }
}
