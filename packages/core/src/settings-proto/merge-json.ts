type JsonObject = Record<string, unknown>

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Applies `change` to `base` the way a JSON merge patch does: objects merge
 * key by key at every depth, `null` removes a key, and anything else,
 * lists included, replaces the old value.
 *
 * @example
 * mergeJson({ theme: 'DARK', developerMode: false }, { developerMode: true })
 * // => { theme: 'DARK', developerMode: true }
 */
export const mergeJson = (base: unknown, change: unknown): unknown => {
  if (!isJsonObject(change)) return change
  const merged: JsonObject = isJsonObject(base) ? { ...base } : {}
  for (const [key, value] of Object.entries(change)) {
    if (value === null) delete merged[key]
    else merged[key] = mergeJson(merged[key], value)
  }
  return merged
}
