import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake } from '../fields'

const BOT_ONLY = ['bot'] as const
const application = { application_id: snowflake('Application') }
const entitlement = { ...application, entitlement_id: snowflake('Entitlement') }

export const monetizationTools = [
  defineTool({
    name: 'discord_list_entitlements',
    toolset: 'monetization',
    command: ['entitlement', 'list'],
    title: 'List entitlements',
    description:
      "List what users and guilds own of an application's SKUs, filtered by user, guild or SKU, in pages before or after an entitlement ID; or get one when entitlement_id is given.",
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /applications/{application_id}/entitlements',
      'GET /applications/{application_id}/entitlements/{entitlement_id}',
    ],
    input: {
      ...application,
      entitlement_id: snowflake('Entitlement').optional(),
      user_id: snowflake('User').optional(),
      guild_id: snowflake('Guild').optional(),
      sku_ids: z.array(snowflake('SKU')).optional().describe('Only entitlements to these SKUs'),
      before: snowflake('Entitlement').optional(),
      after: snowflake('Entitlement').optional(),
      limit: z.int().min(1).max(100).optional().describe('At most 100'),
      exclude_ended: z.boolean().optional().describe('Leave out entitlements that have ended'),
      exclude_deleted: z
        .boolean()
        .optional()
        .describe('Leave out deleted entitlements; true by default'),
      only_active: z.boolean().optional().describe('Only entitlements that are active now'),
    },
    run: (rest, { application_id, entitlement_id, sku_ids, ...query }) =>
      entitlement_id === undefined
        ? rest.request('GET', `/applications/${application_id}/entitlements`, {
            query: { ...query, sku_ids: sku_ids?.join(',') },
          })
        : rest.request('GET', `/applications/${application_id}/entitlements/${entitlement_id}`),
  }),
  defineTool({
    name: 'discord_create_test_entitlement',
    toolset: 'monetization',
    command: ['entitlement', 'create-test'],
    title: 'Grant a test entitlement',
    description:
      'Give a user or guild a SKU for free, to test a premium feature. Test entitlements never expire until deleted.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /applications/{application_id}/entitlements'],
    input: {
      ...application,
      sku_id: snowflake('SKU'),
      owner_id: snowflake('User or guild'),
      owner_type: z.enum(['guild', 'user']).describe('Whether owner_id is a guild or a user'),
    },
    run: (rest, { application_id, owner_type, ...body }) =>
      rest.request('POST', `/applications/${application_id}/entitlements`, {
        body: { ...body, owner_type: owner_type === 'guild' ? 1 : 2 },
      }),
  }),
  defineTool({
    name: 'discord_delete_test_entitlement',
    toolset: 'monetization',
    command: ['entitlement', 'delete-test'],
    title: 'Delete a test entitlement',
    description: 'Take back a test entitlement. Entitlements that were paid for cannot be deleted.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['DELETE /applications/{application_id}/entitlements/{entitlement_id}'],
    input: entitlement,
    run: (rest, { application_id, entitlement_id }) =>
      rest.request('DELETE', `/applications/${application_id}/entitlements/${entitlement_id}`),
  }),
  defineTool({
    name: 'discord_consume_entitlement',
    toolset: 'monetization',
    command: ['entitlement', 'consume'],
    title: 'Consume an entitlement',
    description:
      'Mark a one-time purchase as used, such as after granting the item it bought. This cannot be undone.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['POST /applications/{application_id}/entitlements/{entitlement_id}/consume'],
    input: entitlement,
    run: (rest, { application_id, entitlement_id }) =>
      rest.request(
        'POST',
        `/applications/${application_id}/entitlements/${entitlement_id}/consume`,
      ),
  }),
  defineTool({
    name: 'discord_list_sku_subscriptions',
    toolset: 'monetization',
    command: ['sku', 'subscriptions'],
    title: 'List SKU subscriptions',
    description:
      'List the subscriptions to a subscription SKU, of one user unless subscription_id is given, in pages before or after a subscription ID; or get one when subscription_id is given.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: [
      'GET /skus/{sku_id}/subscriptions',
      'GET /skus/{sku_id}/subscriptions/{subscription_id}',
    ],
    input: {
      sku_id: snowflake('SKU'),
      subscription_id: snowflake('Subscription').optional(),
      user_id: snowflake('User').optional(),
      before: snowflake('Subscription').optional(),
      after: snowflake('Subscription').optional(),
      limit: z.int().min(1).max(100).optional().describe('At most 100'),
    },
    run: (rest, { sku_id, subscription_id, ...query }) =>
      subscription_id === undefined
        ? rest.request('GET', `/skus/${sku_id}/subscriptions`, { query })
        : rest.request('GET', `/skus/${sku_id}/subscriptions/${subscription_id}`, {
            query: { user_id: query.user_id },
          }),
  }),
]
