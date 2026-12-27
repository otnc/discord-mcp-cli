import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../../rest/rest-client'
import { allTools } from '../all-tools'
import { withoutGatewayStore } from '../without-gateway-store'

const APPLICATION = '123456789012345678'
const MESSAGE = '223456789012345678'
const TOKEN = 'a token/with+symbols'

const requestsOf = async (name: string, input: Record<string, unknown>) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ attachments: [] }))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls.map(([method, path, options]) => ({
    method,
    path,
    ...(options as { body?: Record<string, unknown>; query?: unknown }),
  }))
}

describe('interaction follow-ups', () => {
  it('sends an ephemeral follow-up to the interaction webhook route', async () => {
    const requests = await requestsOf('discord_send_interaction_followup', {
      application_id: APPLICATION,
      interaction_token: TOKEN,
      content: 'only for you',
      flags: ['EPHEMERAL'],
    })
    expect(requests).toEqual([
      {
        method: 'POST',
        path: `/webhooks/${APPLICATION}/${encodeURIComponent(TOKEN)}`,
        query: { thread_id: undefined, with_components: undefined },
        body: { content: 'only for you', flags: 64, attachments: undefined },
        files: undefined,
      },
    ])
  })

  it.each([
    ['discord_get_interaction_followup', 'GET'],
    ['discord_delete_interaction_followup', 'DELETE'],
  ])('%s addresses the follow-up by message ID', async (name, method) => {
    const requests = await requestsOf(name, {
      application_id: APPLICATION,
      interaction_token: TOKEN,
      message_id: MESSAGE,
    })
    expect(requests).toEqual([
      {
        method,
        path: `/webhooks/${APPLICATION}/${encodeURIComponent(TOKEN)}/messages/${MESSAGE}`,
        query: { thread_id: undefined },
      },
    ])
  })

  it('edits a follow-up after reading its attachments', async () => {
    const requests = await requestsOf('discord_edit_interaction_followup', {
      application_id: APPLICATION,
      interaction_token: TOKEN,
      message_id: MESSAGE,
      content: 'edited',
      files: [{ filename: 'x.txt', text: 'x' }],
    })
    const path = `/webhooks/${APPLICATION}/${encodeURIComponent(TOKEN)}/messages/${MESSAGE}`
    expect(requests.map(({ method, path: sentPath }) => [method, sentPath])).toEqual([
      ['GET', path],
      ['PATCH', path],
    ])
    expect(requests[1]?.body?.content).toBe('edited')
    expect(requests[1]?.body?.attachments).toHaveLength(1)
  })
})
