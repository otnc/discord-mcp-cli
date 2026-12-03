import type { GatewayClient } from '@djsk/discord-mcp-cli-core'

/**
 * Opens the Gateway and keeps it open until Ctrl-C or SIGTERM, which close it
 * and resolve, or until it stops on its own with an error, which rejects.
 */
export const runUntilStopped = (gateway: GatewayClient) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      gateway.close()
      resolve()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    gateway.events.once('error', (error) => {
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      reject(error)
    })
    gateway.open()
  })
