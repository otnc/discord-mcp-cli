import { z } from 'zod'
import { sendInParts } from '../../message/send-in-parts'
import { defineTool } from '../define-tool'
import { messageContent, snowflake, splitContent } from '../fields'

const threadId = snowflake('Thread').optional().describe('The thread the message is in')

export const webhookTools = [
  defineTool({
    name: 'discord_get_webhook',
    toolset: 'default',
    command: ['webhook', 'get'],
    title: 'Get the webhook',
    description: 'Get the webhook of the profile: its name, channel and guild.',
    profileTypes: ['webhook'],
    access: 'read',
    routes: ['GET /webhooks/{webhook_id}/{webhook_token}'],
    input: {},
    run: (rest) => rest.request('GET', ''),
  }),
  defineTool({
    name: 'discord_execute_webhook',
    toolset: 'default',
    command: ['webhook', 'execute'],
    title: 'Send a message through the webhook',
    description:
      'Send a message through the webhook of the profile and return the sent messages. Content over 2000 characters is split into several messages; embeds go with the last.',
    profileTypes: ['webhook'],
    access: 'write',
    routes: ['POST /webhooks/{webhook_id}/{webhook_token}'],
    input: {
      ...messageContent,
      content: splitContent,
      username: z.string().min(1).max(80).optional().describe('Override the webhook name'),
      avatar_url: z.url().optional().describe('Override the webhook avatar'),
      thread_id: snowflake('Thread')
        .optional()
        .describe('Send to this thread of the webhook channel'),
    },
    run: (rest, { thread_id, content, embeds, ...every }) =>
      sendInParts((body) => rest.request('POST', '', { query: { wait: true, thread_id }, body }), {
        content,
        every,
        last: { embeds },
      }),
  }),
  defineTool({
    name: 'discord_get_webhook_message',
    toolset: 'default',
    command: ['webhook', 'get-message'],
    title: 'Get a webhook message',
    description: 'Get a message that the webhook sent.',
    profileTypes: ['webhook'],
    access: 'read',
    routes: ['GET /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: { message_id: snowflake('Message'), thread_id: threadId },
    run: (rest, { message_id, thread_id }) =>
      rest.request('GET', `/messages/${message_id}`, { query: { thread_id } }),
  }),
  defineTool({
    name: 'discord_edit_webhook_message',
    toolset: 'default',
    command: ['webhook', 'edit-message'],
    title: 'Edit a webhook message',
    description: 'Edit a message that the webhook sent. Fields left out stay as they are.',
    profileTypes: ['webhook'],
    access: 'write',
    routes: ['PATCH /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: { message_id: snowflake('Message'), thread_id: threadId, ...messageContent },
    run: (rest, { message_id, thread_id, ...body }) =>
      rest.request('PATCH', `/messages/${message_id}`, { query: { thread_id }, body }),
  }),
  defineTool({
    name: 'discord_delete_webhook_message',
    toolset: 'default',
    command: ['webhook', 'delete-message'],
    title: 'Delete a webhook message',
    description: 'Delete a message that the webhook sent.',
    profileTypes: ['webhook'],
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: { message_id: snowflake('Message'), thread_id: threadId },
    run: (rest, { message_id, thread_id }) =>
      rest.request('DELETE', `/messages/${message_id}`, { query: { thread_id } }),
  }),
]
