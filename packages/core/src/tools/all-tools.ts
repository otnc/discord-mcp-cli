import { defaultTools } from './default-tools'
import { applicationTools } from './toolsets/application-tools'
import { auditLogTools } from './toolsets/audit-log-tools'
import { automodTools } from './toolsets/automod-tools'
import { channelAdminTools } from './toolsets/channel-admin-tools'
import { emojiStickerTools } from './toolsets/emoji-sticker-tools'
import { eventTools } from './toolsets/event-tools'
import { guildAdminTools } from './toolsets/guild-admin-tools'
import { guildMembershipTools } from './toolsets/guild-membership-tools'
import { guildOwnerTools } from './toolsets/guild-owner-tools'
import { inboxTools } from './toolsets/inbox-tools'
import { interactionResponseTools } from './toolsets/interaction-response-tools'
import { interactionTools } from './toolsets/interaction-tools'
import { inviteTools } from './toolsets/invite-tools'
import { joinRequestTools } from './toolsets/join-request-tools'
import { messageExtraTools } from './toolsets/message-extra-tools'
import { moderationTools } from './toolsets/moderation-tools'
import { monetizationTools } from './toolsets/monetization-tools'
import { oauth2Tools } from './toolsets/oauth2-tools'
import { roleTools } from './toolsets/role-tools'
import { socialSdkTools } from './toolsets/social-sdk-tools'
import { soundboardTools } from './toolsets/soundboard-tools'
import { stageTools } from './toolsets/stage-tools'
import { threadTools } from './toolsets/thread-tools'
import { userBillingTools } from './toolsets/user-billing-tools'
import { userConnectionTools } from './toolsets/user-connection-tools'
import { userDmTools } from './toolsets/user-dm-tools'
import { userGiftTools } from './toolsets/user-gift-tools'
import { userProfileTools } from './toolsets/user-profile-tools'
import { userQuestTools } from './toolsets/user-quest-tools'
import { userReadStateTools } from './toolsets/user-read-state-tools'
import { userRelationshipTools } from './toolsets/user-relationship-tools'
import { userSavedMessageTools } from './toolsets/user-saved-message-tools'
import { userSessionTools } from './toolsets/user-session-tools'
import { userSettingsTools } from './toolsets/user-settings-tools'
import { voiceStateTools } from './toolsets/voice-state-tools'
import { webhookAdminTools } from './toolsets/webhook-admin-tools'

/** Every curated tool of every toolset; `selectTools` picks the enabled ones. */
export const allTools = [
  ...defaultTools,
  ...moderationTools,
  ...guildAdminTools,
  ...channelAdminTools,
  ...threadTools,
  ...messageExtraTools,
  ...roleTools,
  ...webhookAdminTools,
  ...inviteTools,
  ...eventTools,
  ...emojiStickerTools,
  ...automodTools,
  ...voiceStateTools,
  ...soundboardTools,
  ...stageTools,
  ...auditLogTools,
  ...guildMembershipTools,
  ...joinRequestTools,
  ...userRelationshipTools,
  ...userDmTools,
  ...userProfileTools,
  ...userReadStateTools,
  ...userBillingTools,
  ...userGiftTools,
  ...userQuestTools,
  ...userSettingsTools,
  ...userSavedMessageTools,
  ...userConnectionTools,
  ...userSessionTools,
  ...guildOwnerTools,
  ...applicationTools,
  ...monetizationTools,
  ...interactionResponseTools,
  ...socialSdkTools,
  ...oauth2Tools,
  ...inboxTools,
  ...interactionTools,
]
