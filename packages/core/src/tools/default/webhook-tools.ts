import { z } from 'zod'
import { attachmentUploads, messageFiles } from '../../message/message-files'
import { sendInParts } from '../../message/send-in-parts'
import { defineTool } from '../define-tool'
import { imageDataUri, messageContent, snowflake, splitContent } from '../fields'
import {
  attachmentIdsOf,
  editedAttachments,
  keepAttachments,
  updateAttachments,
} from '../message-attachments'
import { messageComponents } from '../message-components'
import { flagBits, messageFlags, tts, withComponents } from '../message-options'
import { messagePoll } from '../message-poll'

const WEBHOOK_ONLY = ['webhook'] as const

const SentMessageSchema = z.object({ channel_id: z.string() })

const threadId = snowflake('Thread').optional().describe('The thread the message is in')
const slackLink = z.url().max(2048)
const slackAttachments = z
  .array(
    z.looseObject({
      title: z.string().optional(),
      title_link: slackLink.optional(),
      text: z.string().optional(),
      pretext: z.string().optional(),
      color: z
        .string()
        .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/)
        .optional()
        .describe('Hex color, such as #5865f2'),
      author_name: z.string().optional(),
      author_link: slackLink.optional(),
      author_icon: slackLink.optional(),
      image_url: slackLink.optional(),
      thumb_url: slackLink.optional(),
      footer: z.string().optional(),
      footer_icon: slackLink.optional(),
      ts: z.int().optional().describe('Unix time shown in the footer'),
      fields: z
        .array(
          z.looseObject({
            name: z.string().optional(),
            value: z.string().optional(),
            inline: z.boolean().optional(),
          }),
        )
        .optional(),
    }),
  )
  .optional()
  .describe('Slack attachments, which Discord shows as embeds')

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
      'Send a message through the webhook of the profile and return the sent messages. Content over 2000 characters is split into several messages; flags and tts apply to every one, and embeds, files, components and the poll go with the last. In a forum or media channel, give thread_id to reply in a post or thread_name to start one.',
    profileTypes: WEBHOOK_ONLY,
    access: 'write',
    routes: ['POST /webhooks/{webhook_id}/{webhook_token}'],
    input: {
      ...messageContent,
      content: splitContent,
      username: z.string().min(1).max(80).optional().describe('Override the webhook name'),
      avatar_url: z.url().max(2048).optional().describe('Override the webhook avatar'),
      thread_id: snowflake('Thread')
        .optional()
        .describe('Send to this thread of the webhook channel'),
      thread_name: z
        .string()
        .min(1)
        .max(100)
        .optional()
        .describe('Start a post with this name in the forum or media channel of the webhook'),
      applied_tags: z
        .array(snowflake('Forum tag'))
        .max(5)
        .optional()
        .describe('Tags of the post that thread_name starts'),
      files: messageFiles,
      components: messageComponents,
      poll: messagePoll,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'SUPPRESS_NOTIFICATIONS', 'IS_COMPONENTS_V2']),
      tts,
    },
    run: async (
      rest,
      {
        thread_id,
        thread_name,
        applied_tags,
        content,
        embeds,
        files,
        components,
        poll,
        flags,
        ...every
      },
    ) => {
      if (thread_name !== undefined && thread_id !== undefined) {
        throw new Error('Give thread_name or thread_id, not both.')
      }
      if (applied_tags !== undefined && thread_name === undefined) {
        throw new Error('applied_tags needs thread_name: tags go on the post it starts.')
      }
      const upload = files && attachmentUploads(files)
      const last = { embeds, attachments: upload?.attachments, components, poll }
      const everyPart = { ...every, flags: flagBits(flags) }
      const send = (threadId: string | undefined, body: Record<string, unknown>, isLast: boolean) =>
        rest.request('POST', '', {
          query: { wait: true, thread_id: threadId, with_components: withComponents(components) },
          body,
          files: isLast ? upload?.uploads : undefined,
        })
      if (thread_name === undefined) {
        return sendInParts((body, isLast) => send(thread_id, body, isLast), {
          content,
          every: everyPart,
          last,
        })
      }
      // The first part starts the post; the rest must go into it, or each would start another.
      const createdPost: { threadId?: string } = {}
      return sendInParts(
        async (body, isLast) => {
          const message = await send(createdPost.threadId, body, isLast)
          createdPost.threadId ??= SentMessageSchema.parse(message).channel_id
          return message
        },
        { content, every: everyPart, first: { thread_name, applied_tags }, last },
      )
    },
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
    description:
      'Edit a message that the webhook sent: its content, embeds, components, poll and flags, which attachments stay and their alt text or spoiler, and new files to add. Fields left out stay as they are.',
    profileTypes: WEBHOOK_ONLY,
    access: 'write',
    routes: [
      'PATCH /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}',
      'GET /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}',
    ],
    input: {
      message_id: snowflake('Message'),
      thread_id: threadId,
      ...messageContent,
      components: messageComponents,
      poll: messagePoll,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'IS_COMPONENTS_V2']),
      keep_attachments: keepAttachments,
      update_attachments: updateAttachments,
      files: messageFiles.describe('Files to add to the message'),
    },
    run: async (
      rest,
      { message_id, thread_id, flags, keep_attachments, update_attachments, files, ...body },
    ) => {
      const path = `/messages/${message_id}`
      const { attachments, uploads } = await editedAttachments(
        { keep: keep_attachments, changes: update_attachments, files },
        async () => attachmentIdsOf(await rest.request('GET', path, { query: { thread_id } })),
      )
      return rest.request('PATCH', path, {
        query: { thread_id, with_components: withComponents(body.components) },
        body: { ...body, flags: flagBits(flags), attachments },
        files: uploads,
      })
    },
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
      avatar: imageDataUri
        .nullable()
        .optional()
        .describe('Default avatar of the webhook; null removes it'),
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
      text: z.string().max(2000).optional().describe('Message text, up to 2000 characters'),
      username: z
        .string()
        .min(1)
        .max(80)
        .optional()
        .describe("Name shown for this message instead of the webhook's"),
      icon_url: z
        .url()
        .max(2048)
        .optional()
        .describe("URL of an avatar shown for this message instead of the webhook's"),
      attachments: slackAttachments,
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
      wait: z
        .boolean()
        .optional()
        .describe('Wait until the message is sent, so that an error in the payload is returned'),
    },
    run: (rest, { event, payload, thread_id, wait }) =>
      rest.request('POST', '/github', {
        query: { thread_id, wait },
        headers: { 'X-GitHub-Event': event },
        body: payload,
      }),
  }),
]
