import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../../rest/rest-client'
import type { DiscordTool } from '../define-tool'
import { withoutGatewayStore } from '../without-gateway-store'
import { userConnectionTools } from './user-connection-tools'

const tool = (name: string) => {
  const found: DiscordTool | undefined = userConnectionTools.find(
    (candidate) => candidate.name === name,
  )
  if (!found) throw new Error(`No ${name}`)
  return found
}

const run = async (name: string, input: Record<string, unknown>) => {
  const request = vi.fn(async () => undefined)
  const edit = tool(name)
  await edit.run(
    { request } as unknown as RestClient,
    z.object(edit.input).parse(input),
    withoutGatewayStore('unused'),
  )
  return request
}

describe('connection tools', () => {
  it('escapes an account ID that is not plain, such as a domain with a colon', async () => {
    const request = await run('discord_remove_connection', {
      type: 'domain',
      connection_id: 'example.com:8080',
    })
    expect(request).toHaveBeenCalledWith(
      'DELETE',
      '/users/@me/connections/domain/example.com%3A8080',
    )
  })

  it('refuses an account ID that would change the path', () => {
    expect(() =>
      z.object(tool('discord_remove_connection').input).parse({
        type: 'steam',
        connection_id: '../../guilds/1',
      }),
    ).toThrow()
  })

  it('sends only the fields to change', async () => {
    const request = await run('discord_edit_connection', {
      type: 'github',
      connection_id: '42',
      visibility: 0,
    })
    expect(request).toHaveBeenCalledWith('PATCH', '/users/@me/connections/github/42', {
      body: { visibility: 0 },
    })
  })

  it('refuses an edit that changes nothing, before any request', async () => {
    await expect(
      run('discord_edit_connection', { type: 'github', connection_id: '42' }),
    ).rejects.toThrow('Give at least one field to change.')
  })
})
