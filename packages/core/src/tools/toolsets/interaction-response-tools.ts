import { z } from 'zod'
import { attachmentUploads, messageFiles } from '../../message/message-files'
import { defineTool } from '../define-tool'
import { allowedMentions, messageContent, snowflake } from '../fields'
import {
  attachmentIdsOf,
  editedAttachments,
  keepAttachments,
  updateAttachments,
} from '../message-attachments'
import { messageComponents } from '../message-components'
import { messageEmbeds } from '../message-embeds'
import { flagBits, messageFlags, withComponents } from '../message-options'
import { messagePoll } from '../message-poll'

const BOT_ONLY = ['bot'] as const
const interactionToken = z
  .string()
  .min(1)
  .describe('The token of the interaction, from its INTERACTION_CREATE event; valid for 15 minutes')
const original = {
  application_id: snowflake('Application'),
  interaction_token: interactionToken,
  thread_id: snowflake('Thread')
    .optional()
    .describe('The thread the response is in, when it is not in the channel of the interaction'),
}
const originalPath = (applicationId: string, token: string) =>
  `/webhooks/${applicationId}/${encodeURIComponent(token)}/messages/@original`
const followup = {
  application_id: snowflake('Application'),
  interaction_token: interactionToken,
  message_id: snowflake('Message'),
  thread_id: snowflake('Thread')
    .optional()
    .describe('The thread the follow-up is in, when it is not in the channel of the interaction'),
}
const followupPath = (applicationId: string, token: string, messageId: string) =>
  `/webhooks/${applicationId}/${encodeURIComponent(token)}/messages/${messageId}`
const callbackData = z
  .looseObject({
    content: z.string().max(2000).optional(),
    embeds: messageEmbeds.optional(),
    allowed_mentions: allowedMentions,
    components: z
      .array(z.looseObject({ type: z.int().min(1) }))
      .max(40)
      .optional()
      .describe('Message components, or for a modal its labels and text displays'),
    poll: messagePoll,
    flags: z
      .int()
      .min(0)
      .optional()
      .describe('Message flags as a bit field, such as 64 for ephemeral'),
    choices: z
      .array(
        z.looseObject({
          name: z.string().min(1).max(100),
          value: z.union([z.string().max(100), z.number()]),
        }),
      )
      .max(25)
      .optional()
      .describe('Autocomplete choices'),
    custom_id: z.string().min(1).max(100).optional().describe('The ID of the modal'),
    title: z.string().min(1).max(45).optional().describe('The title of the modal'),
  })
  .optional()
  .describe(
    'Payload of the callback: message fields for 4, 5 and 7, choices for 8, and custom_id, title and components for 9',
  )

export const interactionResponseTools = [
  defineTool({
    name: 'discord_respond_to_interaction',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'send'],
    title: 'Respond to an interaction',
    description:
      "Answer an interaction a user sent to the bot, within 3 seconds of receiving it. type is the callback type, such as 4 for a message, 5 to defer one, 6 to defer a component update, 7 to update the component's message, 8 for autocomplete choices and 9 for a modal; data is its payload: message fields for 4 and 7, choices for 8, and custom_id, title and components for 9. The interaction comes from discord_inbox_events while discord-cli gateway runs for the bot.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /interactions/{interaction_id}/{interaction_token}/callback'],
    input: {
      interaction_id: snowflake('Interaction'),
      interaction_token: interactionToken,
      type: z
        .int()
        .min(1)
        .max(12)
        .describe(
          "Callback type: 1 pong, 4 message, 5 deferred message, 6 deferred component update, 7 update the component's message, 8 autocomplete choices, 9 modal, 10 premium required (deprecated), 11 iframe modal, 12 launch the application's Activity",
        ),
      data: callbackData,
      with_response: z
        .boolean()
        .optional()
        .describe('Return the resulting interaction and message'),
    },
    run: (rest, { interaction_id, interaction_token, with_response, ...body }) =>
      rest.request(
        'POST',
        `/interactions/${interaction_id}/${encodeURIComponent(interaction_token)}/callback`,
        { body, query: { with_response } },
      ),
  }),
  defineTool({
    name: 'discord_get_interaction_response',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'get'],
    title: 'Get an interaction response',
    description: 'Get the message the bot sent as its first response to an interaction.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /webhooks/{webhook_id}/{webhook_token}/messages/@original'],
    input: original,
    run: (rest, { application_id, interaction_token, thread_id }) =>
      rest.request('GET', originalPath(application_id, interaction_token), {
        query: { thread_id },
      }),
  }),
  defineTool({
    name: 'discord_edit_interaction_response',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'edit'],
    title: 'Edit an interaction response',
    description:
      'Change the first response to an interaction, such as to fill in a deferred one: its content, embeds, components, poll and flags, which attachments stay and their alt text or spoiler, and new files to add. Fields left out stay as they are.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'PATCH /webhooks/{webhook_id}/{webhook_token}/messages/@original',
      'GET /webhooks/{webhook_id}/{webhook_token}/messages/@original',
    ],
    input: {
      ...original,
      ...messageContent,
      components: messageComponents,
      poll: messagePoll,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'IS_COMPONENTS_V2']),
      keep_attachments: keepAttachments,
      update_attachments: updateAttachments,
      files: messageFiles.describe('Files to add to the response'),
    },
    run: async (
      rest,
      {
        application_id,
        interaction_token,
        thread_id,
        flags,
        keep_attachments,
        update_attachments,
        files,
        ...body
      },
    ) => {
      const path = originalPath(application_id, interaction_token)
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
    name: 'discord_delete_interaction_response',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'delete'],
    title: 'Delete an interaction response',
    description: 'Delete the first response to an interaction.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}/{webhook_token}/messages/@original'],
    input: original,
    run: (rest, { application_id, interaction_token, thread_id }) =>
      rest.request('DELETE', originalPath(application_id, interaction_token), {
        query: { thread_id },
      }),
  }),
  defineTool({
    name: 'discord_send_interaction_followup',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'send-followup'],
    title: 'Send an interaction follow-up',
    description:
      'Send another message after the first response to an interaction, within 15 minutes of receiving it. The EPHEMERAL flag shows it only to the user who sent the interaction.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /webhooks/{webhook_id}/{webhook_token}'],
    input: {
      application_id: snowflake('Application'),
      interaction_token: interactionToken,
      thread_id: snowflake('Thread')
        .optional()
        .describe('Send to this thread, when it is not the channel of the interaction'),
      ...messageContent,
      files: messageFiles,
      components: messageComponents,
      poll: messagePoll,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'EPHEMERAL', 'IS_COMPONENTS_V2']),
    },
    run: (rest, { application_id, interaction_token, thread_id, flags, files, ...body }) => {
      const upload = files && attachmentUploads(files)
      return rest.request(
        'POST',
        `/webhooks/${application_id}/${encodeURIComponent(interaction_token)}`,
        {
          query: { thread_id, with_components: withComponents(body.components) },
          body: { ...body, flags: flagBits(flags), attachments: upload?.attachments },
          files: upload?.uploads,
        },
      )
    },
  }),
  defineTool({
    name: 'discord_get_interaction_followup',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'get-followup'],
    title: 'Get an interaction follow-up',
    description: 'Get a follow-up message the bot sent after its first response to an interaction.',
    profileTypes: BOT_ONLY,
    access: 'read',
    routes: ['GET /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: followup,
    run: (rest, { application_id, interaction_token, message_id, thread_id }) =>
      rest.request('GET', followupPath(application_id, interaction_token, message_id), {
        query: { thread_id },
      }),
  }),
  defineTool({
    name: 'discord_edit_interaction_followup',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'edit-followup'],
    title: 'Edit an interaction follow-up',
    description:
      'Change a follow-up message sent after the first response to an interaction: its content, embeds, components, poll and flags, which attachments stay and their alt text or spoiler, and new files to add. Fields left out stay as they are.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: [
      'PATCH /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}',
      'GET /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}',
    ],
    input: {
      ...followup,
      ...messageContent,
      components: messageComponents,
      poll: messagePoll,
      flags: messageFlags(['SUPPRESS_EMBEDS', 'IS_COMPONENTS_V2']),
      keep_attachments: keepAttachments,
      update_attachments: updateAttachments,
      files: messageFiles.describe('Files to add to the follow-up'),
    },
    run: async (
      rest,
      {
        application_id,
        interaction_token,
        message_id,
        thread_id,
        flags,
        keep_attachments,
        update_attachments,
        files,
        ...body
      },
    ) => {
      const path = followupPath(application_id, interaction_token, message_id)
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
    name: 'discord_delete_interaction_followup',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'delete-followup'],
    title: 'Delete an interaction follow-up',
    description: 'Delete a follow-up message sent after the first response to an interaction.',
    profileTypes: BOT_ONLY,
    access: 'destructive',
    routes: ['DELETE /webhooks/{webhook_id}/{webhook_token}/messages/{message_id}'],
    input: followup,
    run: (rest, { application_id, interaction_token, message_id, thread_id }) =>
      rest.request('DELETE', followupPath(application_id, interaction_token, message_id), {
        query: { thread_id },
      }),
  }),
]
