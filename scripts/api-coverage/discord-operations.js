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

const fetchOperations = async (commit) => {
  const spec = await (
    await fetchOk(
      `https://raw.githubusercontent.com/${REPOSITORY}/${commit}/${SPEC_PATH}`,
      'application/json',
    )
  ).json()
  return extractOperations(spec)
}

const main = async ([command, ref = 'main']) => {
  if (command !== 'update' && command !== 'check') {
    throw new Error('Usage: discord-operations.js <update|check> [ref]')
  }
  const commit = await resolveCommit(ref)
  const operations = await fetchOperations(commit)
  if (command === 'update') {
    const pinned = { source: { repository: REPOSITORY, path: SPEC_PATH, commit }, operations }
    writeFileSync(OPERATIONS_FILE, `${JSON.stringify(pinned, null, 2)}\n`)
    console.log(`Pinned ${operations.length} operations from ${REPOSITORY}@${commit}.`)
    return
  }
  const pinned = JSON.parse(readFileSync(OPERATIONS_FILE, 'utf8'))
  const { added, removed } = diffOperations(pinned.operations, operations)
  if (added.length === 0 && removed.length === 0) {
    console.log(`The pinned operations match ${REPOSITORY}@${commit}.`)
    return
  }
  for (const key of added) console.log(`+ ${key}`)
  for (const key of removed) console.log(`- ${key}`)
  console.log(
    `${REPOSITORY}@${commit} differs from the pinned spec. Run pnpm run coverage:update-spec and pnpm run coverage:docs, and fix the tools whose routes were removed.`,
  )
  process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2))
}
