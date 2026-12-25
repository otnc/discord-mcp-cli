import { describe, expect, it } from 'vitest'
import { routeOf } from './route-of'

describe('routeOf', () => {
  it.each([
    ['GET', '/channels/1/messages/2', 'GET /channels/1/messages/:id', 'channels/1'],
    ['get', '/channels/1/messages?limit=5', 'GET /channels/1/messages', 'channels/1'],
    ['PATCH', '/guilds/3/members/4', 'PATCH /guilds/3/members/:id', 'guilds/3'],
    ['POST', '/webhooks/5/secret-token', 'POST /webhooks/5/:token', 'webhooks/5'],
    [
      'POST',
      '/interactions/7/aW50ZXJhY3Rpb24/callback',
      'POST /interactions/:id/:token/callback',
      '',
    ],
    ['GET', '/entitlements/gift-codes/WUMPUS', 'GET /entitlements/gift-codes/:code', ''],
    [
      'DELETE',
      '/users/@me/entitlements/gift-codes/WUMPUS',
      'DELETE /users/@me/entitlements/gift-codes/:code',
      '',
    ],
    [
      'PUT',
      '/channels/1/messages/2/reactions/%F0%9F%91%8D/@me',
      'PUT /channels/1/messages/:id/reactions/:reaction/@me',
      'channels/1',
    ],
    ['GET', '/users/@me/guilds', 'GET /users/@me/guilds', ''],
    ['GET', '/users/6', 'GET /users/:id', ''],
    ['POST', '', 'POST /', ''],
  ])('keys %s %s as %s', (method, path, key, major) => {
    expect(routeOf(method, path)).toEqual({ key, major })
  })

  it('separates the same route on different channels', () => {
    expect(routeOf('GET', '/channels/1/messages').major).not.toBe(
      routeOf('GET', '/channels/2/messages').major,
    )
  })
})
