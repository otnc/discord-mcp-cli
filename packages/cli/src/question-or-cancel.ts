import type { Interface } from 'node:readline/promises'

/**
 * Asks one question on a readline interface. Ctrl-C rejects with
 * `Cancelled`, because readline otherwise only pauses the input on it and the
 * question would never be answered.
 */
export const questionOrCancel = async (readline: Interface, query: string) => {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  readline.once('SIGINT', cancel)
  try {
    return await readline.question(query, { signal: controller.signal })
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Cancelled', { cause: error })
    throw error
  } finally {
    readline.off('SIGINT', cancel)
  }
}
