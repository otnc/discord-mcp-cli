// atob and btoa exist in Node and Workers alike; Buffer and Uint8Array.fromBase64 do not.
// Spreading a whole settings proto into String.fromCharCode overflows the call stack.
const CHUNK = 0x8000

export const bytesFromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

export const bytesToBase64 = (bytes: Uint8Array) => {
  const chunks: string[] = []
  for (let start = 0; start < bytes.length; start += CHUNK) {
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + CHUNK)))
  }
  return btoa(chunks.join(''))
}
