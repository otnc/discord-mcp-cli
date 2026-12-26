import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const REPOSITORY = 'discord/discord-api-spec'
const SPEC_PATH = 'specs/openapi.json'
const METHODS = ['get', 'post', 'put', 'patch', 'delete']
const OPERATIONS_FILE = new URL('./discord-api-operations.json', import.meta.url)

const operationKey = ({ method, path }) => `${method} ${path}`

// Not localeCompare: its order depends on the ICU data in each Node version.
const compareCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** Lists the spec's operations as `{ method, path, operationId }`, sorted by path, then method. */
export const extractOperations = (spec) =>
  Object.entries(spec.paths)
    .flatMap(([path, item]) =>
      METHODS.filter((method) => item[method]).map((method) => ({
        method: method.toUpperCase(),
        path,
        operationId: item[method].operationId,
      })),
    )
    .sort(
      (a, b) =>
        compareCodeUnits(a.path, b.path) ||
        METHODS.indexOf(a.method.toLowerCase()) - METHODS.indexOf(b.method.toLowerCase()),
    )

/** The operations only one side has, as `METHOD path` strings. */
export const diffOperations = (pinned, latest) => {
  const pinnedKeys = new Set(pinned.map(operationKey))
  const latestKeys = new Set(latest.map(operationKey))
  return {
    added: [...latestKeys].filter((key) => !pinnedKeys.has(key)),
    removed: [...pinnedKeys].filter((key) => !latestKeys.has(key)),
  }
}

// Sort object keys for stable comparisons, but preserve array order (e.g. tuple items).
const sortedKeys = (_key, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => compareCodeUnits(a, b)))
    : value

// Include only components reachable from this request. Recording a reference before
// visiting its target lets recursive schemas share the same component.
const requestDigest = (spec, request) => {
  const components = new Map()
  const visit = (value) => {
    if (!value || typeof value !== 'object') return
    const ref = value.$ref
    if (typeof ref === 'string' && !components.has(ref)) {
      if (!ref.startsWith('#/')) throw new Error(`Unsupported request reference: ${ref}`)
      const target = ref
        .slice(2)
        .split('/')
        .reduce((node, part) => node?.[part.replaceAll('~1', '/').replaceAll('~0', '~')], spec)
      if (target === undefined) throw new Error(`Missing request reference: ${ref}`)
      components.set(ref, target)
      visit(target)
    }
    for (const child of Object.values(value)) visit(child)
  }
  visit(request)
  const json = JSON.stringify([request, Object.fromEntries(components)], sortedKeys)
  return createHash('sha256').update(json).digest('hex')
}

/** Pin request bodies and parameters separately from operation IDs and responses. */
export const extractRequestSchemas = (spec, operations) => {
  const schemas = {}
  for (const operation of operations) {
    const item = spec.paths[operation.path]
    const { requestBody, parameters } = item[operation.method.toLowerCase()]
    const request = { requestBody, parameters: [...(item.parameters ?? []), ...(parameters ?? [])] }
    if (requestBody || request.parameters.length) {
      schemas[operationKey(operation)] = requestDigest(spec, request)
    }
  }
  return schemas
}

export const changedRequests = (pinned, latest) => {
  const previous = new Set(pinned.operations.map(operationKey))
  return latest.operations
    .map(operationKey)
    .filter((key) => previous.has(key) && pinned.requestSchemas[key] !== latest.requestSchemas[key])
}

const githubHeaders = (accept) => ({
  accept,
  ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
})

const fetchOk = async (url, accept) => {
  const response = await fetch(url, { headers: githubHeaders(accept) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

const resolveCommit = async (ref) =>
  (
    await fetchOk(
      `https://api.github.com/repos/${REPOSITORY}/commits/${encodeURIComponent(ref)}`,
      'application/vnd.github.sha',
    )
  ).text()

const fetchSpec = async (commit) => {
  const spec = await (
    await fetchOk(
      `https://raw.githubusercontent.com/${REPOSITORY}/${commit}/${SPEC_PATH}`,
      'application/json',
    )
  ).json()
  const operations = extractOperations(spec)
  return {
    source: { repository: REPOSITORY, path: SPEC_PATH, commit },
    operations,
    requestSchemas: extractRequestSchemas(spec, operations),
  }
}

const main = async ([command, ref = 'main']) => {
  if (command !== 'update' && command !== 'check') {
    throw new Error('Usage: discord-operations.js <update|check> [ref]')
  }
  const commit = await resolveCommit(ref)
  const latest = await fetchSpec(commit)
  if (command === 'update') {
    writeFileSync(OPERATIONS_FILE, `${JSON.stringify(latest, null, 2)}\n`)
    console.log(
      `Pinned ${latest.operations.length} operations and their requests from ${REPOSITORY}@${commit}.`,
    )
    return
  }
  const pinned = JSON.parse(readFileSync(OPERATIONS_FILE, 'utf8'))
  const { added, removed } = diffOperations(pinned.operations, latest.operations)
  const changed = changedRequests(pinned, latest)
  if (added.length === 0 && removed.length === 0 && changed.length === 0) {
    console.log(`The pinned operations and requests match ${REPOSITORY}@${commit}.`)
    return
  }
  for (const key of added) console.log(`+ ${key}`)
  for (const key of removed) console.log(`- ${key}`)
  if (changed.length) {
    console.log(`Request schemas changed for ${changed.length} operations:`)
    for (const key of changed.slice(0, 12)) console.log(`~ ${key}`)
    if (changed.length > 12) console.log(`... and ${changed.length - 12} more`)
  }
  console.log(
    `${REPOSITORY}@${commit} differs from the pinned spec. Review affected tools, then run pnpm run coverage:update-spec and pnpm run coverage:docs.`,
  )
  process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2))
}
