/** Groups of tools; `default` is always offered, the others are opt-in. */
export const TOOLSETS = [
  'default',
  'moderation',
  'channels-admin',
  'roles',
  'webhooks-admin',
  'invites',
  'events',
  'emoji-stickers',
  'automod',
  'voice-state',
  'audit-log',
  'guild-membership',
  'join-requests',
  'user-relationships',
  'user-dms',
  'user-profile',
  'user-read-states',
  'user-billing',
  'user-gifts',
  'user-quests',
] as const
export type Toolset = (typeof TOOLSETS)[number]
