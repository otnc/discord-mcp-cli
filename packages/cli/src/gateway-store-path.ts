import { homedir } from 'node:os'
import { defaultGatewayStorePath } from '@djsk/discord-mcp-cli-core'

/** The Gateway store file of a profile on this machine, shared by the daemon and the tools. */
export const gatewayStorePath = (profileName: string) =>
  defaultGatewayStorePath({
    env: process.env,
    platform: process.platform,
    homeDir: homedir(),
    profileName,
  })
