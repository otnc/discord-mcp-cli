// Bits the web client sets when it detects a client mod, from jQuery (119) down to
// Moonlight (11): https://docs.discord.food/reference#launch-signature
const CLIENT_MOD_BITS = [119, 108, 100, 91, 84, 75, 61, 55, 48, 38, 24, 11].reduce(
  (mask, bit) => mask | (1n << BigInt(bit)),
  0n,
)

/**
 * Turns a random UUID into the launch signature of a web client that detected
 * no client mods, by clearing the bits that would report one. A plain random
 * UUID sets at least one of them in all but 1 of 4096 launches.
 *
 * @example
 * launchSignatureFrom(crypto.randomUUID())
 * // => '477bea01-90cb-422d-9a38-aaa66ed3e25e'
 */
export const launchSignatureFrom = (randomUuid: string) => {
  const cleared = BigInt(`0x${randomUuid.replaceAll('-', '')}`) & ~CLIENT_MOD_BITS
  const hex = cleared.toString(16).padStart(32, '0')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
