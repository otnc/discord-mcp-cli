import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const USER = '223456789012345678'
const CHANNEL = '323456789012345678'

const findTool = (name: string) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return tool
}

/** Parses the input as the MCP server would, runs the tool and returns the one request it sent. */
const sentRequest = async (name: string, input: Record<string, unknown>) => {
  const tool = findTool(name)
  const request = vi.fn(
    async (_method: string, _path: string, _options?: { body?: unknown; query?: unknown }) => ({}),
  )
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  expect(request).toHaveBeenCalledTimes(1)
  const [[method, path, options] = []] = request.mock.calls
  return { route: `${method} ${path}`, ...JSON.parse(JSON.stringify(options ?? {})) }
}

describe('guild owner tools', () => {
  it('creates an empty guild, or one from a template', async () => {
    expect(await sentRequest('discord_create_guild', { name: '  Test  ' })).toEqual({
      route: 'POST /guilds',
      body: { name: 'Test' },
    })
    expect(
      await sentRequest('discord_create_guild', { name: 'Test', template_code: 'abc' }),
    ).toEqual({ route: 'POST /guilds/templates/abc', body: { name: 'Test' } })
  })

  it.each([
    [true, 1],
    [false, 0],
  ])('sends required %s as MFA level %i', async (required, level) => {
    expect(await sentRequest('discord_set_guild_mfa_level', { guild_id: GUILD, required })).toEqual(
      { route: `POST /guilds/${GUILD}/mfa`, body: { level } },
    )
  })

  it('sends the new owner and the emailed code to the guild', async () => {
    expect(
      await sentRequest('discord_transfer_guild', { guild_id: GUILD, owner_id: USER, code: '1' }),
    ).toEqual({ route: `PATCH /guilds/${GUILD}`, body: { owner_id: USER, code: '1' } })
  })

  it('asks a person before deleting or handing over a guild', () => {
    expect(findTool('discord_delete_guild').confirmation?.({ guild_id: GUILD } as never)).toContain(
      GUILD,
    )
    expect(
      findTool('discord_transfer_guild').confirmation?.({
        guild_id: GUILD,
        owner_id: USER,
      } as never),
    ).toContain(USER)
  })

  it.each([
    ['not_rated', 0],
    ['explicit', 1],
    ['safe', 2],
    ['age_restricted', 3],
  ])('sends content level %s as %i', async (level, value) => {
    const { body } = await sentRequest('discord_edit_guild', {
      guild_id: GUILD,
      owner_configured_content_level: level,
    })
    expect(body).toEqual({ owner_configured_content_level: value })
  })
})

describe('discord_add_role_members', () => {
  it('sends the members to the role in one request', async () => {
    const ROLE = '423456789012345678'
    expect(
      await sentRequest('discord_add_role_members', {
        guild_id: GUILD,
        role_id: ROLE,
        member_ids: [USER],
      }),
    ).toEqual({
      route: `PATCH /guilds/${GUILD}/roles/${ROLE}/members`,
      body: { member_ids: [USER] },
    })
  })
})

describe('discord_get_guild_insights', () => {
  it.each([
    ['hourly', 0],
    ['daily', 1],
    ['weekly', 2],
    ['monthly', 3],
  ])('sends interval %s as %i with the dates', async (interval, value) => {
    expect(
      await sentRequest('discord_get_guild_insights', {
        guild_id: GUILD,
        report: 'engagement/overview',
        start: '2026-11-01T00:00:00Z',
        end: '2026-12-01T00:00:00Z',
        interval,
      }),
    ).toEqual({
      route: `GET /guilds/${GUILD}/analytics/engagement/overview`,
      query: { start: '2026-11-01T00:00:00Z', end: '2026-12-01T00:00:00Z', interval: value },
    })
  })

  it('asks for every followed channel by default in the report by channel', async () => {
    const report = 'channel-following/following-guild-size-by-channel'
    expect(
      (await sentRequest('discord_get_guild_insights', { guild_id: GUILD, report })).query,
    ).toEqual({ channel_id: '0' })
    expect(
      (
        await sentRequest('discord_get_guild_insights', {
          guild_id: GUILD,
          report,
          channel_id: CHANNEL,
        })
      ).query,
    ).toEqual({ channel_id: CHANNEL })
  })

  it('leaves the channel out of the other reports', async () => {
    expect(
      (
        await sentRequest('discord_get_guild_insights', {
          guild_id: GUILD,
          report: 'channel-following/reach',
          channel_id: CHANNEL,
        })
      ).query,
    ).toEqual({})
  })
})
