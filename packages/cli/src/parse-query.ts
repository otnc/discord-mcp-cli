/**
 * Reads a URL query string, such as `limit=50&ids=1&ids=2`, into request query
 * values. A name given more than once becomes an array, as Discord expects for
 * repeated parameters.
 *
 * @example
 * parseQuery('limit=50&ids=1&ids=2') // => { limit: '50', ids: ['1', '2'] }
 */
export const parseQuery = (text: string) => {
  const params = new URLSearchParams(text)
  return Object.fromEntries(
    [...new Set(params.keys())].map((name) => {
      const values = params.getAll(name)
      return [name, values.length === 1 ? values[0] : values]
    }),
  )
}
