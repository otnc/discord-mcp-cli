import { createInterface } from 'node:readline/promises'
import { questionOrCancel } from './question-or-cancel'

/** Asks a yes/no question on stderr, so stdout stays clean for the command's output. */
export const confirm = async (question: string) => {
  const readline = createInterface({ input: process.stdin, output: process.stderr })
  try {
    const answer = await questionOrCancel(readline, `${question} [y/N] `)
    return /^y(?:es)?$/i.test(answer.trim())
  } finally {
    readline.close()
  }
}

/**
 * Asks before a destructive action, and throws unless the answer is yes.
 * Without a terminal to ask on, it throws a message that asks for `--yes`.
 *
 * @example
 * if (!args.yes) await confirmOrRequireYes('DELETE', `Send DELETE ${path}?`)
 */
export const confirmOrRequireYes = async (action: string, question: string) => {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error(`${action} needs --yes when discord-cli is not run interactively`)
  }
  if (!(await confirm(question))) throw new Error('Cancelled')
}
