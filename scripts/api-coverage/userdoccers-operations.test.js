import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffRoutes, extractRoutes, sortRoutes } from './userdoccers-operations.js'

test('reads each route header, with its parameters renamed and its deprecation', () => {
  const mdx = [
    '<RouteHeader method="GET" url="/guilds/{guild.id}/members/{user.id}" supportsBot>',
    '  Get Guild Member',
    '</RouteHeader>',
    '',
    '<RouteHeader',
    '  method="POST"',
    '  url="/presences"',
    '  deprecated',
    '>',
    '  Update Presence',
    '</RouteHeader>',
  ].join('\n')
  assert.deepEqual(extractRoutes(mdx, 'resources/guild'), [
    {
      method: 'GET',
      path: '/guilds/{guild_id}/members/{user_id}',
      name: 'Get Guild Member',
      page: 'resources/guild',
    },
    {
      method: 'POST',
      path: '/presences',
      name: 'Update Presence',
      page: 'resources/guild',
      deprecated: true,
    },
  ])
})

test('sorts routes by path, then method', () => {
  const route = (method, path) => ({ method, path, name: path, page: 'p' })
  assert.deepEqual(
    sortRoutes([route('DELETE', '/b'), route('PATCH', '/a'), route('GET', '/a')]).map(
      ({ method, path }) => `${method} ${path}`,
    ),
    ['GET /a', 'PATCH /a', 'DELETE /b'],
  )
})

test('reports routes added and removed upstream', () => {
  const get = { method: 'GET', path: '/a', name: 'A', page: 'p' }
  const post = { method: 'POST', path: '/a', name: 'A2', page: 'p' }
  const renamed = { ...get, name: 'Renamed' }
  assert.deepEqual(diffRoutes([get, post], [renamed]), { added: [], removed: ['POST /a'] })
  assert.deepEqual(diffRoutes([get], [get, post]), { added: ['POST /a'], removed: [] })
})
