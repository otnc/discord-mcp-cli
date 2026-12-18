// Chromium's brand greasing (components/embedder_support/user_agent_utils.cc): the
// fake brand's punctuation, its version and the order of the brands all follow
// from the major version.
const GREASY_CHARACTERS = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_']
const GREASED_VERSIONS = ['8', '99', '24']
const BRAND_POSITIONS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
]

/**
 * Returns the `Sec-CH-UA` value Chrome on Windows sends for the given major
 * version: the greased brand, `Chromium` and `Google Chrome`, in the order
 * Chrome itself picks for that version.
 *
 * @example
 * secChUa(131) // => '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"'
 */
export const secChUa = (chromeMajorVersion: number) => {
  const major = String(chromeMajorVersion)
  const greasedBrand = `Not${GREASY_CHARACTERS[chromeMajorVersion % 11]}A${GREASY_CHARACTERS[(chromeMajorVersion + 1) % 11]}Brand`
  const brands = [
    { brand: greasedBrand, version: GREASED_VERSIONS[chromeMajorVersion % 3] },
    { brand: 'Chromium', version: major },
    { brand: 'Google Chrome', version: major },
  ]
  const positions = BRAND_POSITIONS[chromeMajorVersion % 6]
  return brands
    .map((entry, index) => ({ ...entry, position: positions[index] }))
    .sort((a, b) => a.position - b.position)
    .map(({ brand, version }) => `"${brand}";v="${version}"`)
    .join(', ')
}
