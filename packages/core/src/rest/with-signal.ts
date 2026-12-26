import type { RestClient } from './rest-client'

/**
 * Returns a client that sends every request with `signal`, so cancelling one
 * call — such as a cancelled MCP tool call — also cancels its Discord
 * requests and any rate limit wait before them. A signal a request carries
 * itself still applies: either one aborting cancels the request.
 *
 * @example
 * const rest = withSignal(client.rest, ctx.mcpReq.signal)
 * await tool.run(rest, input, context)
 */
export const withSignal = (rest: RestClient, signal: AbortSignal): RestClient => ({
  request: (method, path, options = {}) =>
    rest.request(method, path, {
      ...options,
      signal: options.signal === undefined ? signal : AbortSignal.any([options.signal, signal]),
    }),
})
