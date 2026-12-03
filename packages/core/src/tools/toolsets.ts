/** Groups of tools; `default` is always offered, the others are opt-in. */
export const TOOLSETS = [
  'default',
  'moderation',
  'channels-admin',
  'roles',
  'webhooks-admin',
  'invites',
  'events',
] as const
export type Toolset = (typeof TOOLSETS)[number]
