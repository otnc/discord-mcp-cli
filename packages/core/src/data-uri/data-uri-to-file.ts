import { z } from 'zod'
import type { FileAttachment } from '../rest/rest-client'

const DataUriSchema = z
  .string()
  .regex(/^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*=*)$/)
  .transform((uri) => {
    const [, type, base64] = uri.match(/^data:([^;]+);base64,(.*)$/) ?? []
    return { type: type ?? '', base64: base64 ?? '' }
  })

const extensionOf = (type: string) => {
  switch (type) {
    case 'image/png':
    case 'image/apng':
      return 'png'
    case 'image/gif':
      return 'gif'
    case 'image/jpeg':
      return 'jpg'
    case 'image/webp':
      return 'webp'
    case 'image/avif':
      return 'avif'
    case 'application/json':
      return 'json'
    case 'text/csv':
      return 'csv'
    default:
      throw new Error(`No file name extension for ${type}`)
  }
}

/**
 * Decodes a base64 data URI into a file to send in a multipart body, named
 * `baseName` with the extension of its type.
 *
 * @example
 * dataUriToFile('data:image/png;base64,iVBORw0KGgo=', 'sticker')
 * // => { name: 'sticker.png', data: Blob { type: 'image/png', ... } }
 */
export const dataUriToFile = (uri: string, baseName: string): FileAttachment => {
  const { type, base64 } = DataUriSchema.parse(uri)
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  return { name: `${baseName}.${extensionOf(type)}`, data: new Blob([bytes], { type }) }
}
