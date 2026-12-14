import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const APP = '123456789012345678'
const TEAM = '223456789012345678'
const COMMAND = '323456789012345678'

const toolNamed = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool, and returns the body it sends. */
const sentBody = async (name: string, input: Record<string, unknown>) => {
  const tool = toolNamed(name)
  const request = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}))
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return (request.mock.calls[0]?.[2] as { body?: unknown } | undefined)?.body
}

describe('application fields', () => {
  it('sets the team, content filter and Activity size of an application', async () => {
    expect(
      await sentBody('discord_edit_application', {
        team_id: TEAM,
        explicit_content_filter: 'always',
        max_participants: 8,
      }),
    ).toEqual({ team_id: TEAM, explicit_content_filter: 1, max_participants: 8 })
  })

  it('lets Discord launch the Activity of an entry point command', async () => {
    expect(
      await sentBody('discord_create_command', {
        application_id: APP,
        name: 'launch',
        type: 'primary_entry_point',
        handler: 'discord_launch_activity',
      }),
    ).toMatchObject({ type: 4, handler: 2 })
    expect(
      await sentBody('discord_edit_command', {
        application_id: APP,
        command_id: COMMAND,
        handler: 'app',
      }),
    ).toEqual({ handler: 1 })
  })

  it('refuses a handler on a command that is not an entry point', async () => {
    await expect(
      sentBody('discord_create_command', {
        application_id: APP,
        name: 'ping',
        description: 'Ping',
        handler: 'app',
      }),
    ).rejects.toThrow('handler needs type primary_entry_point')
  })
})
