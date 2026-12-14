import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

export const userBillingTools = [
  defineTool({
    name: 'discord_list_subscriptions',
    toolset: 'user-billing',
    command: ['subscription', 'list'],
    title: 'List your subscriptions',
    description: 'List your Nitro and other subscriptions, with their plans and renewal dates.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/billing/subscriptions'],
    input: {
      include_inactive: z
        .boolean()
        .optional()
        .describe('Also list subscriptions that ended or were canceled'),
    },
    run: (rest, query) => rest.request('GET', '/users/@me/billing/subscriptions', { query }),
  }),
  defineTool({
    name: 'discord_cancel_subscription',
    toolset: 'user-billing',
    command: ['subscription', 'cancel'],
    title: 'Cancel a subscription',
    description: 'Cancel a subscription, such as Nitro. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/billing/subscriptions/{subscription_id}'],
    input: { subscription_id: snowflake('Subscription') },
    confirmation: ({ subscription_id }) => `Cancel subscription ${subscription_id}?`,
    run: (rest, { subscription_id }) =>
      rest.request('DELETE', `/users/@me/billing/subscriptions/${subscription_id}`),
  }),
  defineTool({
    name: 'discord_list_payment_sources',
    toolset: 'user-billing',
    command: ['payment-source', 'list'],
    title: 'List your payment methods',
    description: 'List the cards and other payment methods saved to your account.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/billing/payment-sources'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/billing/payment-sources'),
  }),
  defineTool({
    name: 'discord_list_payments',
    toolset: 'user-billing',
    command: ['payment', 'list'],
    title: 'List your payments',
    description: 'List your payment history, newest first.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/billing/payments'],
    input: {
      limit: z.int().min(1).max(100).default(20).describe('Most payments to return, 1 to 100'),
      before: snowflake('Payment').optional().describe('List payments older than this one'),
    },
    run: (rest, query) => rest.request('GET', '/users/@me/billing/payments', { query }),
  }),
  defineTool({
    name: 'discord_list_boost_slots',
    toolset: 'user-billing',
    command: ['boost', 'list'],
    title: 'List your server boosts',
    description:
      'List your server boost slots, with the guild each one is applied to and its cooldown.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/guilds/premium/subscription-slots'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/guilds/premium/subscription-slots'),
  }),
  defineTool({
    name: 'discord_boost_guild',
    toolset: 'user-billing',
    command: ['boost', 'apply'],
    title: 'Boost a guild',
    description:
      'Apply free boost slots from discord_list_boost_slots to a guild. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /guilds/{guild_id}/premium/subscriptions'],
    input: {
      guild_id: snowflake('Guild'),
      slot_ids: z
        .array(snowflake('Boost slot'))
        .min(1)
        .describe('Boost slots to apply, as discord_list_boost_slots lists them'),
    },
    confirmation: ({ guild_id, slot_ids }) =>
      `Apply ${slot_ids.length} boost${slot_ids.length === 1 ? '' : 's'} to guild ${guild_id}?`,
    run: (rest, { guild_id, slot_ids }) =>
      rest.request('PUT', `/guilds/${guild_id}/premium/subscriptions`, {
        body: { user_premium_guild_subscription_slot_ids: slot_ids },
      }),
  }),
  defineTool({
    name: 'discord_remove_guild_boost',
    toolset: 'user-billing',
    command: ['boost', 'remove'],
    title: 'Remove a boost from a guild',
    description:
      'Take one of your boosts off a guild. The slot then has a cooldown before it can boost again. A person confirms it first.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /guilds/{guild_id}/premium/subscriptions/{subscription_id}'],
    input: {
      guild_id: snowflake('Guild'),
      subscription_id: snowflake('Boost').describe('The applied boost, not the slot'),
    },
    confirmation: ({ guild_id, subscription_id }) =>
      `Remove boost ${subscription_id} from guild ${guild_id}?`,
    run: (rest, { guild_id, subscription_id }) =>
      rest.request('DELETE', `/guilds/${guild_id}/premium/subscriptions/${subscription_id}`),
  }),
]
