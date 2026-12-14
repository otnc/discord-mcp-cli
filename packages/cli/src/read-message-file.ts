import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

/**
 * Reads a file to attach to a message, named after its path. Discord types an
 * attachment by its file name, so the contents go as a generic data URI.
 * Throws when the file cannot be read.
 *
 * @example
 * readMessageFile('out/review.md')
 * // => { filename: 'review.md', data: 'data:application/octet-stream;base64,IyBSZXZpZXc=' }
 */
export const readMessageFile = (path: string) => {
  const bytes = (() => {
    try {
      return readFileSync(path)
    } catch (error) {
      throw new Error(`cannot read ${path}: ${(error as Error).message}`, { cause: error })
    }
  })()
  return {
    filename: basename(path),
    data: `data:application/octet-stream;base64,${bytes.toString('base64')}`,
  }
}
