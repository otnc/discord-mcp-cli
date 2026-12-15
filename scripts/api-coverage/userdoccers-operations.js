import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const REPOSITORY = 'discord-userdoccers/discord-userdoccers'
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
const OPERATIONS_FILE = new URL('./userdoccers-operations.json', import.meta.url)

const operationKey = ({ method, path }) => `${method} ${path}`

// Not localeCompare: its order depends on the ICU data in each Node version.
const compareCodeUnits = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

const attribute = (attributes, name) => attributes.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]

/**
 * Lists the routes a Userdoccers page documents with `<RouteHeader>`, as
 * `{ method, path, name, page }` plus `deprecated: true` when the page marks it so.
 * Path parameters become `{guild_id}` instead of Userdoccers' `{guild.id}`.
 *
 * @example
 * extractRoutes('<RouteHeader method="GET" url="/guilds/{guild.id}">\n  Get Guild\n</RouteHeader>', 'resources/guild')
 * // => [{ method: 'GET', path: '/guilds/{guild_id}', name: 'Get Guild', page: 'resources/guild' }]
 */
export const extractRoutes = (mdx, page) =>
  [...mdx.matchAll(/<RouteHeader\b([^>]*)>([\s\S]*?)<\/RouteHeader>/g)].map(
    ([, attributes, name]) => ({
      method: attribute(attributes, 'method'),
      path: attribute(attributes, 'url').replace(
        /\{([^}]+)\}/g,
        (_, param) => `{${param.replaceAll('.', '_')}}`,
      ),
      name: name.trim(),
      page,
      ...(/\bdeprecated\b/.test(attributes) && { deprecated: true }),
    }),
  )

/** Sorts routes by path, then method, as `discord-api-operations.json` is. */
export const sortRoutes = (routes) =>
  routes.toSorted(
    (a, b) =>
      compareCodeUnits(a.path, b.path) || METHODS.indexOf(a.method) - METHODS.indexOf(b.method),
  )

/** The routes only one side has, as `METHOD path` strings. */
export const diffRoutes = (pinned, latest) => {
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

const fetchRoutes = async (ref) => {
  const commit = await (
    await fetchOk(
      `https://api.github.com/repos/${REPOSITORY}/commits/${encodeURIComponent(ref)}`,
      'application/vnd.github.sha',
    )
  ).text()
  const { tree } = await (
    await fetchOk(
      `https://api.github.com/repos/${REPOSITORY}/git/trees/${commit}?recursive=1`,
      'application/vnd.github+json',
    )
  ).json()
  const pages = tree
    // Pages starting with _ show how the site renders example routes.
    .map(({ path }) => path.match(/^pages\/((?:[^_/][^/]*\/)*[^_/][^/]*)\.mdx$/)?.[1])
    .filter((page) => page !== undefined)
  const routes = await Promise.all(
    pages.map(async (page) =>
      extractRoutes(
        await (
          await fetchOk(
            `https://raw.githubusercontent.com/${REPOSITORY}/${commit}/pages/${page}.mdx`,
            'text/plain',
          )
        ).text(),
        page,
      ),
    ),
  )
  return { commit, routes: sortRoutes(routes.flat()) }
}

const main = async ([command, ref = 'master']) => {
  if (command !== 'update' && command !== 'check') {
    throw new Error('Usage: userdoccers-operations.js <update|check> [ref]')
  }
  const { commit, routes } = await fetchRoutes(ref)
  if (command === 'update') {
    const pinned = { source: { repository: REPOSITORY, commit }, operations: routes }
    writeFileSync(OPERATIONS_FILE, `${JSON.stringify(pinned, null, 2)}\n`)
    console.log(`Pinned ${routes.length} routes from ${REPOSITORY}@${commit}.`)
    return
  }
  const pinned = JSON.parse(readFileSync(OPERATIONS_FILE, 'utf8'))
  const { added, removed } = diffRoutes(pinned.operations, routes)
  if (added.length === 0 && removed.length === 0) {
    console.log(`The pinned routes match ${REPOSITORY}@${commit}.`)
    return
  }
  for (const key of added) console.log(`+ ${key}`)
  for (const key of removed) console.log(`- ${key}`)
  console.log(
    `${REPOSITORY}@${commit} differs from the pinned routes. Run pnpm run coverage:update-userdoccers, sort the new routes into client-api-scope.json and run pnpm run coverage:docs.`,
  )
  process.exitCode = 1
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2))
}
