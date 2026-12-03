import type { ToolContext } from './define-tool'

/**
 * A tool context with no Gateway store, whose `gatewayStore` throws `reason`.
 * For servers that cannot read the store, such as serverless ones, and for
 * running tools that do not need it.
 *
 * @example
 * tool.run(rest, input, withoutGatewayStore('Gateway tools need discord-cli gateway on this machine'))
 */
export const withoutGatewayStore = (reason: string): ToolContext => ({
  gatewayStore: () => {
    throw new Error(reason)
  },
})
