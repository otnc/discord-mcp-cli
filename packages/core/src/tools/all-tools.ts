import { defaultTools } from './default-tools'
import { auditLogTools } from './toolsets/audit-log-tools'
import { automodTools } from './toolsets/automod-tools'
import { channelAdminTools } from './toolsets/channel-admin-tools'
import { emojiStickerTools } from './toolsets/emoji-sticker-tools'
import { eventTools } from './toolsets/event-tools'
import { inviteTools } from './toolsets/invite-tools'
import { moderationTools } from './toolsets/moderation-tools'
import { roleTools } from './toolsets/role-tools'
import { voiceStateTools } from './toolsets/voice-state-tools'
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
  ...emojiStickerTools,
  ...automodTools,
  ...voiceStateTools,
  ...auditLogTools,
]
