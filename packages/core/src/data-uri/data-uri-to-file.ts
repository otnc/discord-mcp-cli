import type { FileAttachment } from '../rest/rest-client'
import { dataUriToBlob } from './data-uri-to-blob'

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
  const data = dataUriToBlob(uri)
  return { name: `${baseName}.${extensionOf(data.type)}`, data }
}
