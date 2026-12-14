import { z } from 'zod'

/** A base64 data URI of any media type, which may carry parameters such as `charset`. */
export const DATA_URI = /^data:[a-z]+\/[a-z0-9.+-]+(?:;[a-z-]+=[^;,]+)*;base64,[A-Za-z0-9+/]*=*$/

const DataUriSchema = z
  .string()
  .regex(DATA_URI)
  .transform((uri) => {
    const [, type, base64] = uri.match(/^data:(.+);base64,(.*)$/) ?? []
    return { type: type ?? '', base64: base64 ?? '' }
  })

/**
 * Decodes a base64 data URI into a Blob of its media type, parameters such as
 * `charset` included. Throws when the text is not a base64 data URI.
 *
 * @example
 * dataUriToBlob('data:text/plain;charset=utf-8;base64,aGk=') // => Blob { type: 'text/plain;charset=utf-8', size: 2 }
 */
export const dataUriToBlob = (uri: string) => {
  const { type, base64 } = DataUriSchema.parse(uri)
  return new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type })
}
