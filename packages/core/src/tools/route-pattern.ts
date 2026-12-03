/**
 * Turns a route such as `GET /channels/{channel_id}/messages` into a pattern
 * that matches the requests it describes, such as `GET /channels/123/messages`.
 * Each `{name}` matches one path segment.
 *
 * @example
 * routePattern('GET /users/{user_id}').test('GET /users/123') // => true
 */
export const routePattern = (route: string) =>
  new RegExp(`^${route.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{[^}]+\}/g, '[^/]+')}$`)
