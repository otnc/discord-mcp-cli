import { defineTool } from '../define-tool'
import { snowflake, USER_ONLY } from '../fields'

export const userReadStateTools = [
  defineTool({
    name: 'discord_mark_read',
    toolset: 'user-read-states',
    command: ['message', 'mark-read'],
    title: 'Mark a channel read',
    description:
      'Mark a channel or DM as read up to a message, usually its newest one. This clears its unread state and mentions on every device.',
    profileTypes: USER_ONLY,
    access: 'write',
    routes: ['POST /channels/{channel_id}/messages/{message_id}/ack'],
    input: { channel_id: snowflake('Channel'), message_id: snowflake('Message') },
    run: (rest, { channel_id, message_id }) =>
      rest.request('POST', `/channels/${channel_id}/messages/${message_id}/ack`, {
        body: { token: null },
      }),
  }),
]
