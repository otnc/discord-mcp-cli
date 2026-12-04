import { z } from 'zod'
import { defineTool } from '../define-tool'
import { messageContent, snowflake } from '../fields'

const BOT_ONLY = ['bot'] as const
const interactionToken = z
  .string()
  .min(1)
  .describe('The token of the interaction, from its INTERACTION_CREATE event; valid for 15 minutes')
const original = { application_id: snowflake('Application'), interaction_token: interactionToken }
const originalPath = (applicationId: string, token: string) =>
  `/webhooks/${applicationId}/${encodeURIComponent(token)}/messages/@original`

export const interactionResponseTools = [
  defineTool({
    name: 'discord_respond_to_interaction',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'send'],
    title: 'Respond to an interaction',
    description:
      "Answer an interaction a user sent to the bot, within 3 seconds of receiving it. type is the callback type, such as 4 for a message, 5 to defer one, 6 to defer a component update, 7 to update the component's message, 8 for autocomplete choices and 9 for a modal; data is its payload as the Discord API defines it. The interaction comes from discord_inbox_events while discord-cli gateway runs for the bot.",
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['POST /interactions/{interaction_id}/{interaction_token}/callback'],
    input: {
      interaction_id: snowflake('Interaction'),
      interaction_token: interactionToken,
      type: z.int().min(1).max(12),
      data: z.record(z.string(), z.unknown()).optional(),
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
    run: (rest, { application_id, interaction_token }) =>
      rest.request('GET', originalPath(application_id, interaction_token)),
  }),
  defineTool({
    name: 'discord_edit_interaction_response',
    toolset: 'interaction-responses',
    command: ['interaction-response', 'edit'],
    title: 'Edit an interaction response',
    description:
      'Change the first response to an interaction, such as to fill in a deferred one. Fields left out stay as they are.',
    profileTypes: BOT_ONLY,
    access: 'write',
    routes: ['PATCH /webhooks/{webhook_id}/{webhook_token}/messages/@original'],
    input: {
      ...original,
      ...messageContent,
      components: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe('Component objects as defined by the Discord API'),
    },
    run: (rest, { application_id, interaction_token, ...body }) =>
      rest.request('PATCH', originalPath(application_id, interaction_token), { body }),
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
    run: (rest, { application_id, interaction_token }) =>
      rest.request('DELETE', originalPath(application_id, interaction_token)),
  }),
]
