import assert from 'node:assert/strict'
import { test } from 'node:test'
import { diffOperations, extractOperations } from './discord-operations.js'

test('lists each method of each path, sorted by path and then method', () => {
  const spec = {
    paths: {
      '/users/@me': {
        parameters: [],
        patch: { operationId: 'update_my_user' },
        get: { operationId: 'get_my_user' },
      },
      '/channels/{channel_id}': { delete: { operationId: 'delete_channel' } },
    },
  }
  assert.deepEqual(extractOperations(spec), [
    { method: 'DELETE', path: '/channels/{channel_id}', operationId: 'delete_channel' },
    { method: 'GET', path: '/users/@me', operationId: 'get_my_user' },
    { method: 'PATCH', path: '/users/@me', operationId: 'update_my_user' },
  ])
})

test('reports operations added and removed upstream', () => {
  const get = { method: 'GET', path: '/a', operationId: 'a' }
  const post = { method: 'POST', path: '/a', operationId: 'a2' }
  const renamed = { ...get, operationId: 'renamed' }
  assert.deepEqual(diffOperations([get, post], [renamed]), { added: [], removed: ['POST /a'] })
  assert.deepEqual(diffOperations([get], [get, post]), { added: ['POST /a'], removed: [] })
})
