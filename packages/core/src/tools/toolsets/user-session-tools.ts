import { z } from 'zod'
import { defineTool } from '../define-tool'
import { USER_ONLY } from '../fields'

export const userSessionTools = [
  defineTool({
    name: 'discord_list_sessions',
    toolset: 'user-sessions',
    command: ['session', 'list'],
    title: 'List logged-in sessions',
    description:
      'List up to 50 devices and browsers logged in to your account, with when each was last used and its id_hash.',
    profileTypes: USER_ONLY,
    access: 'read',
    routes: ['GET /auth/sessions'],
    input: {},
    run: (rest) => rest.request('GET', '/auth/sessions'),
  }),
  defineTool({
    name: 'discord_log_out_sessions',
    toolset: 'user-sessions',
    command: ['session', 'log-out'],
    title: 'Log out sessions',
    description:
      'Log out devices and browsers by the id_hash discord_list_sessions gives. Discord asks for multi-factor authentication here when the account has it: the person is asked for a code from their authenticator app or a backup code.',
    profileTypes: USER_ONLY,
    access: 'destructive',
    routes: ['POST /auth/sessions/logout'],
    input: {
      session_id_hashes: z
        .array(z.string().min(1))
        .min(1)
        .max(64)
        .describe('id_hash of each session'),
    },
    run: (rest, { session_id_hashes }) =>
      rest.request('POST', '/auth/sessions/logout', { body: { session_id_hashes } }),
  }),
]
