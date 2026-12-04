import { readFileSync } from 'node:fs'
import { basename, extname } from 'node:path'

const typeOf = (extension: string) => {
  switch (extension.toLowerCase()) {
    case '.png':
      return 'image/png'
    case '.apng':
      return 'image/apng'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.avif':
      return 'image/avif'
    case '.json':
      return 'application/json'
    default:
      return undefined
  }
}

/**
 * Reads a file into a base64 data URI, its type taken from the extension, for
 * tool options that take a file. Throws when the extension is not one Discord
 * takes for images or stickers, or when the file cannot be read.
 *
 * @example
 * readFileAsDataUri('wave.png') // => 'data:image/png;base64,iVBORw0...'
 */
export const readFileAsDataUri = (path: string) => {
  const type = typeOf(extname(path))
  if (type === undefined) {
    throw new Error(
      `${basename(path)} is not a .png, .apng, .jpg, .jpeg, .gif, .webp, .avif or .json file`,
    )
  }
  const bytes = (() => {
    try {
      return readFileSync(path)
    } catch (error) {
      throw new Error(`cannot read ${path}: ${(error as Error).message}`, { cause: error })
    }
  })()
  return `data:${type};base64,${bytes.toString('base64')}`
}
