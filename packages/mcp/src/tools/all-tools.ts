import { defaultTools } from './default-tools'
import { channelAdminTools } from './toolsets/channel-admin-tools'
import { eventTools } from './toolsets/event-tools'
import { inviteTools } from './toolsets/invite-tools'
import { moderationTools } from './toolsets/moderation-tools'
import { roleTools } from './toolsets/role-tools'
import { webhookAdminTools } from './toolsets/webhook-admin-tools'

/** Every curated tool of every toolset; `selectTools` picks the enabled ones. */
export const allTools = [
  ...defaultTools,
  ...moderationTools,
  ...channelAdminTools,
  ...roleTools,
  ...webhookAdminTools,
  ...inviteTools,
  ...eventTools,
]
