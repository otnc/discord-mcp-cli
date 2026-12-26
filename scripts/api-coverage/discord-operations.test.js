import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changedRequests,
  diffOperations,
  extractOperations,
  extractRequestSchemas,
} from './discord-operations.js'

const snapshot = (spec) => {
  const operations = extractOperations(spec)
  return { operations, requestSchemas: extractRequestSchemas(spec, operations) }
}

test('reports only routes using a changed nested request field, including recursive schemas', () => {
  const body = { $ref: '#/components/requestBodies/Message' }
  const spec = {
    paths: {
      '/messages': { post: { requestBody: body }, get: { responses: { 200: body } } },
      '/other': { put: { requestBody: body } },
    },
    components: {
      requestBodies: {
        Message: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } },
        },
      },
      schemas: {
        Item: {
          properties: {
            text: { type: 'string', maxLength: 2000 },
            child: { $ref: '#/components/schemas/Item' },
          },
        },
      },
    },
  }
  const pinned = snapshot(spec)
  spec.components.schemas.Item.properties.text = { maxLength: 2000, type: 'string' }
  spec.paths['/messages'].get.responses[201] = {}
  assert.deepEqual(changedRequests(pinned, snapshot(spec)), [])
  spec.components.schemas.Item.properties.text.maxLength = 4000
  assert.deepEqual(changedRequests(pinned, snapshot(spec)), ['POST /messages', 'PUT /other'])
})

test('tracks path and operation parameters and request body additions and removals', () => {
  const spec = {
    paths: {
      '/a': {
        parameters: [{ in: 'path', name: 'id', schema: { type: 'string' } }],
        get: { parameters: [{ in: 'query', name: 'limit', schema: { maximum: 100 } }] },
        post: {},
      },
    },
  }
  const pinned = snapshot(spec)
  spec.paths['/a'].get.parameters[0].schema.maximum = 50
  assert.deepEqual(changedRequests(pinned, snapshot(spec)), ['GET /a'])
  spec.paths['/a'].parameters[0].schema.minLength = 1
  assert.deepEqual(changedRequests(pinned, snapshot(spec)), ['GET /a', 'POST /a'])
  const before = snapshot(spec)
  spec.paths['/a'].post.requestBody = { required: true }
  spec.paths['/a'].put = { requestBody: { required: true } }
  const after = snapshot(spec)
  assert.deepEqual(changedRequests(before, after), ['POST /a'])
  assert.deepEqual(changedRequests(after, before), ['POST /a'])
})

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
