import { z } from 'zod'
import { defineTool } from '../define-tool'
import { auditLogReason, BOT_OR_USER, imageDataUri, snowflake } from '../fields'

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
      avatar: imageDataUri.optional(),
      reason: auditLogReason,
    },
    run: (rest, { channel_id, reason, ...body }) =>
      rest.request('POST', `/channels/${channel_id}/webhooks`, { body, reason }),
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
  defineTool({
    name: 'discord_get_webhook_info',
    toolset: 'webhooks-admin',
    command: ['webhook', 'info'],
    title: 'Get a webhook by ID',
    description:
      'Get a webhook of a guild by its ID: its name, channel and creator, without its token. Needs Manage Webhooks.',
    profileTypes: BOT_OR_USER,
    access: 'read',
    routes: ['GET /webhooks/{webhook_id}'],
    input: { webhook_id: snowflake('Webhook') },
    run: async (rest, { webhook_id }) => {
      const [webhook] = withoutCredentials([await rest.request('GET', `/webhooks/${webhook_id}`)])
      return webhook
    },
  }),
  defineTool({
    name: 'discord_edit_webhook',
    toolset: 'webhooks-admin',
    command: ['webhook', 'edit'],
    title: 'Edit a webhook',
    description:
      "Change a webhook's name or avatar, or move it to another channel of the guild. Needs Manage Webhooks.",
    profileTypes: BOT_OR_USER,
    access: 'write',
    routes: ['PATCH /webhooks/{webhook_id}'],
    input: {
      webhook_id: snowflake('Webhook'),
      name: z.string().min(1).max(80).optional(),
      avatar: imageDataUri
        .nullable()
        .optional()
        .describe('Default avatar of the webhook; null removes it'),
      channel_id: snowflake('Channel').optional().describe('Move the webhook to this channel'),
      reason: auditLogReason,
    },
    run: async (rest, { webhook_id, reason, ...body }) => {
      const [webhook] = withoutCredentials([
        await rest.request('PATCH', `/webhooks/${webhook_id}`, { body, reason }),
      ])
      return webhook
    },
  }),
]
