import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

// Not named `code`: the target guard reads a `code` argument as an invite.
const giftCode = z
  .string()
  .regex(/^[A-Za-z0-9]{8,32}$/)
  .describe('Gift code, the part after discord.gift/')

export const userGiftTools = [
  defineTool({
    name: 'discord_list_giftable_entitlements',
    toolset: 'user-gifts',
    command: ['gift', 'list-giftable'],
    title: 'List what you can gift',
    description: 'List the purchases you own that can be turned into gift codes.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/entitlements/gifts'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/entitlements/gifts'),
  }),
  defineTool({
    name: 'discord_list_gift_codes',
    toolset: 'user-gifts',
    command: ['gift', 'list'],
    title: 'List your gift codes',
    description:
      'List the gift codes you created, with whether they were redeemed. sku_ids and subscription_plan_id narrow the list.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/entitlements/gift-codes'],
    input: {
      sku_ids: z
        .array(snowflake('SKU'))
        .min(1)
        .optional()
        .describe('Only gift codes for these SKUs'),
      subscription_plan_id: snowflake('Subscription plan')
        .optional()
        .describe('Only gift codes for this subscription plan'),
    },
    run: (rest, query) => rest.request('GET', '/users/@me/entitlements/gift-codes', { query }),
  }),
  defineTool({
    name: 'discord_get_gift_code',
    toolset: 'user-gifts',
    command: ['gift', 'get'],
    title: 'Look up a gift code',
    description: 'See what a gift code gives, who sent it and whether it was redeemed.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /entitlements/gift-codes/{code}'],
    input: { gift_code: giftCode },
    run: (rest, { gift_code }) =>
      rest.request('GET', `/entitlements/gift-codes/${gift_code}`, {
        query: { with_subscription_plan: true },
      }),
  }),
  defineTool({
    name: 'discord_create_gift_code',
    toolset: 'user-gifts',
    command: ['gift', 'create'],
    title: 'Create a gift code',
    description:
      'Turn a giftable purchase from discord_list_giftable_entitlements into a gift code. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /users/@me/entitlements/gift-codes'],
    input: {
      sku_id: snowflake('SKU'),
      subscription_plan_id: snowflake('Subscription plan').optional(),
    },
    confirmation: ({ sku_id }) => `Create a gift code from your SKU ${sku_id}?`,
    run: (rest, body) => rest.request('POST', '/users/@me/entitlements/gift-codes', { body }),
  }),
  defineTool({
    name: 'discord_revoke_gift_code',
    toolset: 'user-gifts',
    command: ['gift', 'revoke'],
    title: 'Revoke a gift code',
    description: 'Revoke a gift code you created that nobody redeemed. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/entitlements/gift-codes/{code}'],
    input: { gift_code: giftCode },
    confirmation: ({ gift_code }) => `Revoke gift code ${gift_code}?`,
    run: (rest, { gift_code }) =>
      rest.request('DELETE', `/users/@me/entitlements/gift-codes/${gift_code}`),
  }),
  defineTool({
    name: 'discord_redeem_gift_code',
    toolset: 'user-gifts',
    command: ['gift', 'redeem'],
    title: 'Redeem a gift code',
    description:
      'Redeem a gift code on your account. Check it with discord_get_gift_code first. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /entitlements/gift-codes/{code}/redeem'],
    input: { gift_code: giftCode },
    confirmation: ({ gift_code }) => `Redeem gift code ${gift_code} on this account?`,
    run: (rest, { gift_code }) =>
      rest.request('POST', `/entitlements/gift-codes/${gift_code}/redeem`, { body: {} }),
  }),
]
