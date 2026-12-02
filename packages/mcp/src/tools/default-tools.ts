import { accountTools } from './default/account-tools'
import { channelTools } from './default/channel-tools'
import { guildTools } from './default/guild-tools'
import { messageTools } from './default/message-tools'
import { webhookTools } from './default/webhook-tools'

/** The curated tools of the `default` toolset. */
export const defaultTools = [
  ...accountTools,
  ...guildTools,
  ...channelTools,
  ...messageTools,
  ...webhookTools,
]
