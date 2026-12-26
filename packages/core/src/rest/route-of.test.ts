import { describe, expect, it } from 'vitest'
import { routeOf } from './route-of'

describe('routeOf', () => {
  it.each([
    ['GET', '/channels/1/messages/2', 'GET /channels/1/messages/:id', 'channels/1'],
    ['get', '/channels/1/messages?limit=5', 'GET /channels/1/messages', 'channels/1'],
    ['PATCH', '/guilds/3/members/4', 'PATCH /guilds/3/members/:id', 'guilds/3'],
    [
      'POST',
      '/webhooks/5/secret-token',
      'POST /webhooks/5/:token',
      expect.stringMatching(/^webhooks\/5\/[0-9a-z]+$/),
    ],
    [
      'POST',
      '/interactions/7/aW50ZXJhY3Rpb24/callback',
      'POST /interactions/:id/:token/callback',
      expect.stringMatching(/^interactions\/7\/[0-9a-z]+$/),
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

  it('separates webhook and interaction routes by token without keeping the token', () => {
    for (const path of ['/webhooks/5', '/interactions/5']) {
      const first = routeOf('POST', `${path}/first-secret/callback`)
      const again = routeOf('POST', `${path}/first-secret/callback`)
      const other = routeOf('POST', `${path}/second-secret/callback`)
      expect(first.major).toBe(again.major)
      expect(first.major).not.toBe(other.major)
      expect(first.key).not.toContain('first-secret')
      expect(first.major).not.toContain('first-secret')
    }
  })
})
