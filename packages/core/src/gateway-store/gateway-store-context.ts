import type { ToolContext } from '../tools/define-tool'
import type { GatewayStoreReader } from './create-gateway-store-reader'
import { openGatewayStoreReader } from './open-gateway-store'

/**
 * Builds the tool context of a profile whose Gateway store is a local file.
 * The file is opened on the first tool call that reads it, so a server starts
 * before the daemon has ever run; a failed open is tried again on the next call.
 *
 * @example
 * const toolContext = gatewayStoreContext((profileName) =>
 *   defaultGatewayStorePath({ env, platform: process.platform, homeDir: homedir(), profileName }),
 * )
 * toolContext('bot-main').gatewayStore().messages({ limit: 10 })
 */
export const gatewayStoreContext =
  (storePath: (profileName: string) => string) =>
  (profileName: string): ToolContext => {
    let reader: GatewayStoreReader | undefined
    return {
      gatewayStore: () => {
        reader ??= openGatewayStoreReader(storePath(profileName), profileName).store
        return reader
      },
    }
  }
