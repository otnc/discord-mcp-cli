import { z } from 'zod'
import { sendInParts } from '../../message/send-in-parts'
import { defineTool } from '../define-tool'
import { imageDataUri, messageContent, snowflake, splitContent } from '../fields'

const WEBHOOK_ONLY = ['webhook'] as const

const threadId = snowflake('Thread').optional().describe('The thread the message is in')

export const webhookTools = [
  defineTool({
    name: 'discord_get_webhook',
    toolset: 'default',
    command: ['webhook', 'get'],
    title: 'Get the webhook',
    description: 'Get the webhook of the profile: its name, channel and guild.',
    profileTypes: WEBHOOK_ONLY,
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
    profileTypes: WEBHOOK_ONLY,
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
    profileTypes: WEBHOOK_ONLY,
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
    profileTypes: WEBHOOK_ONLY,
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
    profileTypes: WEBHOOK_ONLY,
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: { message_id: snowflake('Message'), thread_id: threadId },
    run: (rest, { message_id, thread_id }) =>
      rest.request('DELETE', `/messages/${message_id}`, { query: { thread_id } }),
  }),
  defineTool({
    name: 'discord_edit_this_webhook',
    toolset: 'default',
    command: ['webhook', 'edit-self'],
    title: 'Edit this webhook',
    description:
      "Change the profile's webhook name or avatar. It cannot move to another channel without a bot or user token.",
    profileTypes: WEBHOOK_ONLY,
    access: 'write',
    routes: ['PATCH /webhooks/{webhook_id}/{webhook_token}'],
    input: {
      name: z.string().min(1).max(80).optional(),
      avatar: imageDataUri.nullable().optional(),
    },
    run: async (rest, body) => {
      const {
        token: _token,
        url: _url,
        ...webhook
      } = z.looseObject({}).parse(await rest.request('PATCH', '', { body }))
      return webhook
    },
  }),
  defineTool({
    name: 'discord_delete_this_webhook',
    toolset: 'default',
    command: ['webhook', 'delete-self'],
    title: 'Delete this webhook',
    description: "Delete the profile's webhook. Its URL stops working, so the profile does too.",
    profileTypes: WEBHOOK_ONLY,
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}/{webhook_token}'],
    input: {},
    run: (rest) => rest.request('DELETE', ''),
  }),
  defineTool({
    name: 'discord_execute_slack_webhook',
    toolset: 'default',
    command: ['webhook', 'execute-slack'],
    title: 'Send a Slack-style webhook message',
    description:
      'Send a message through the webhook from a Slack incoming webhook payload: text, username, icon_url and Slack attachments.',
    profileTypes: WEBHOOK_ONLY,
    access: 'write',
    routes: ['POST /webhooks/{webhook_id}/{webhook_token}/slack'],
    input: {
      text: z.string().max(2000).optional(),
      username: z.string().min(1).max(80).optional(),
      icon_url: z.url().optional(),
      attachments: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe('Slack attachment objects'),
      thread_id: threadId,
    },
    run: (rest, { thread_id, ...body }) =>
      rest.request('POST', '/slack', { query: { wait: true, thread_id }, body }),
  }),
  defineTool({
    name: 'discord_execute_github_webhook',
    toolset: 'default',
    command: ['webhook', 'execute-github'],
    title: 'Send a GitHub event to the webhook',
    description:
      'Post a GitHub webhook event, such as push or issues, which Discord turns into an embed. payload is the JSON GitHub sends for that event. Discord answers with nothing and drops events it does not show.',
    profileTypes: WEBHOOK_ONLY,
    access: 'write',
    routes: ['POST /webhooks/{webhook_id}/{webhook_token}/github'],
    input: {
      event: z.string().min(1).describe('GitHub event name, sent as X-GitHub-Event'),
      payload: z.record(z.string(), z.unknown()).describe('The event payload GitHub sends'),
      thread_id: threadId,
    },
    run: (rest, { event, payload, thread_id }) =>
      rest.request('POST', '/github', {
        query: { thread_id },
        headers: { 'X-GitHub-Event': event },
        body: payload,
      }),
  }),
]
