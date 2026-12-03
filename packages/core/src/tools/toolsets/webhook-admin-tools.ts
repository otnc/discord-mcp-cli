import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, snowflake } from '../fields'

const WebhookListSchema = z.array(z.looseObject({}))

/** Listing should not spread webhook credentials into the conversation. */
const withoutCredentials = (webhooks: unknown) =>
  WebhookListSchema.parse(webhooks).map(({ token: _token, url: _url, ...webhook }) => webhook)

export const webhookAdminTools = [
  defineTool({
    name: 'discord_list_webhooks',
    toolset: 'webhooks-admin',
    command: ['webhook', 'list'],
    title: 'List webhooks',
    description:
      'List the webhooks of a channel, or of a whole guild when guild_id is given instead. Tokens and URLs are left out.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /channels/{channel_id}/webhooks', 'GET /guilds/{guild_id}/webhooks'],
    input: {
      channel_id: snowflake('Channel').optional(),
      guild_id: snowflake('Guild').optional(),
    },
    run: async (rest, { channel_id, guild_id }) => {
      if ((channel_id === undefined) === (guild_id === undefined)) {
        throw new Error('Give either channel_id or guild_id.')
      }
      const path =
        channel_id === undefined
          ? `/guilds/${guild_id}/webhooks`
          : `/channels/${channel_id}/webhooks`
      return withoutCredentials(await rest.request('GET', path))
    },
  }),
  defineTool({
    name: 'discord_create_webhook',
    toolset: 'webhooks-admin',
    command: ['webhook', 'create'],
    title: 'Create a webhook',
    description:
      'Create a webhook in a channel. The result includes its URL, which lets anyone post to the channel; use it for a webhook profile and do not share it.',
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['POST /channels/{channel_id}/webhooks'],
    input: {
      channel_id: snowflake('Channel'),
      name: z.string().min(1).max(80),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, name, reason }) =>
      rest.request('POST', `/channels/${channel_id}/webhooks`, { body: { name }, reason }),
  }),
  defineTool({
    name: 'discord_delete_webhook',
    toolset: 'webhooks-admin',
    command: ['webhook', 'delete'],
    title: 'Delete a webhook',
    description: 'Delete a webhook. Anything using its URL stops working.',
    profileTypes: BOT_OR_USER,
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}'],
    input: { webhook_id: snowflake('Webhook'), reason: auditLogReason },
    run: (rest, { webhook_id, reason }) =>
      rest.request('DELETE', `/webhooks/${webhook_id}`, { reason }),
  }),
]
