import { z } from 'zod'
import { defineTool } from '../define-tool'
import { USER_ONLY } from '../fields'

const connectionType = z
  .string()
  .regex(/^[a-z0-9-]+$/, 'Expected a connection type such as steam or github')
  .describe('The service, such as steam, github or spotify, as discord_list_connections gives it')
const connectionId = z
  .string()
  .min(1)
  .regex(/^[^/?#]+$/, 'Expected an account ID')
  .describe('The account ID on that service, as discord_list_connections gives it')
const visibility = z
  .union([z.literal(0), z.literal(1)])
  .describe('0 shows it to you only, 1 to everyone')

const connectionPath = (type: string, id: string) =>
  `/users/@me/connections/${type}/${encodeURIComponent(id)}`

export const userConnectionTools = [
  defineTool({
    name: 'discord_list_connections',
    toolset: 'user-connections',
    command: ['connection', 'list'],
    title: 'List connected accounts',
    description:
      'List the accounts on other services connected to your Discord account, such as Steam or GitHub, with whether each shows on your profile. An OAuth2 profile needs the connections scope.',
    profileTypes: ['user', 'oauth'],
    access: 'read',
    routes: ['GET /users/@me/connections'],
    input: {},
    run: (rest) => rest.request('GET', '/users/@me/connections'),
  }),
  defineTool({
    name: 'discord_edit_connection',
    toolset: 'user-connections',
    command: ['connection', 'edit'],
    title: 'Edit a connected account',
    description:
      'Change whether a connected account shows on your profile, shows its activity, or syncs friends. Not every service supports every field.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['PATCH /users/@me/connections/{connection_type}/{connection_id}'],
    input: {
      type: connectionType,
      connection_id: connectionId,
      visibility: visibility.optional(),
      metadata_visibility: visibility
        .optional()
        .describe('Who sees its details: 0 you only, 1 everyone'),
      show_activity: z.boolean().optional().describe('Show its activity in your status'),
      friend_sync: z
        .boolean()
        .optional()
        .describe('Sync your friends on the other service to Discord'),
    },
    run: (rest, { type, connection_id, ...body }) => {
      if (Object.keys(body).length === 0) throw new Error('Give at least one field to change.')
      return rest.request('PATCH', connectionPath(type, connection_id), { body })
    },
  }),
  defineTool({
    name: 'discord_remove_connection',
    toolset: 'user-connections',
    command: ['connection', 'remove'],
    title: 'Remove a connected account',
    description:
      'Disconnect an account on another service. You also leave any guild you joined through that connection.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['DELETE /users/@me/connections/{connection_type}/{connection_id}'],
    input: { type: connectionType, connection_id: connectionId },
    run: (rest, { type, connection_id }) =>
      rest.request('DELETE', connectionPath(type, connection_id)),
  }),
]
