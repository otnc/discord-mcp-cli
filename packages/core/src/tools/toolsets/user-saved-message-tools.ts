import { z } from 'zod'
import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

export const userSavedMessageTools = [
  defineTool({
    name: 'discord_list_saved_messages',
    toolset: 'user-saved-messages',
    command: ['saved-message', 'list'],
    title: 'List saved messages',
    description:
      'List the messages you saved for later and your reminders, each with the message and when it was saved; due_at is set for a reminder.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /users/@me/saved-messages'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/saved-messages'),
  }),
  defineTool({
    name: 'discord_save_message',
    toolset: 'user-saved-messages',
    command: ['saved-message', 'save'],
    title: 'Save a message',
    description:
      'Save a message for later, or set a reminder with due_at. Saving one that is already saved replaces its reminder. Up to 200 messages without a reminder can be saved.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PUT /users/@me/saved-messages/{channel_id}/{message_id}'],
    input: {
      channel_id: snowflake('Channel'),
      message_id: snowflake('Message'),
      due_at: z.iso
        .datetime({ offset: true })
        .optional()
        .describe('When to remind you, as an ISO 8601 time'),
    },
    run: (rest, { channel_id, message_id, due_at }) =>
      rest.request('PUT', `/users/@me/saved-messages/${channel_id}/${message_id}`, {
        body: { due_at },
      }),
  }),
  defineTool({
    name: 'discord_unsave_message',
    toolset: 'user-saved-messages',
    command: ['saved-message', 'remove'],
    title: 'Unsave a message',
    description: 'Remove a message from your saved messages, with its reminder.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['DELETE /users/@me/saved-messages/{channel_id}/{message_id}'],
    input: { channel_id: snowflake('Channel'), message_id: snowflake('Message') },
    run: (rest, { channel_id, message_id }) =>
      rest.request('DELETE', `/users/@me/saved-messages/${channel_id}/${message_id}`),
  }),
]
