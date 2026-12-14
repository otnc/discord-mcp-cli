import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const ROLE_A = '223456789012345678'
const ROLE_B = '323456789012345678'
const NOW = Date.parse('2026-12-01T00:00:00.000Z')

/** Runs discord_filter_members against `respond` and returns the body it sent. */
const filterMembers = async (
  input: Record<string, unknown>,
  respond: () => unknown = () => ({}),
) => {
  const tool = allTools.find((candidate) => candidate.name === 'discord_filter_members')
  if (!tool) throw new Error('No tool discord_filter_members')
  const request = vi.fn(async (_method: string, _path: string, _options?: { body?: unknown }) =>
    respond(),
  )
  const result = await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse({ guild_id: GUILD, ...input }) as never,
    withoutGatewayStore('unused'),
  )
  const [[method, path, options] = []] = request.mock.calls
  return { method, path, body: JSON.parse(JSON.stringify(options?.body)), result }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('discord_filter_members', () => {
  it('sends every filter under and_query in the shape of the members-search route', async () => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    const { method, path, body } = await filterMembers({
      usernames: ['ali'],
      role_ids: [ROLE_A],
      any_role_ids: [ROLE_B],
      joined_after: '2026-01-01T00:00:00Z',
      joined_before: '2026-02-01T00:00:00Z',
      join_source_types: [3],
      invite_codes: ['abc'],
      pending: false,
      rejoined: true,
      flagged_for_spam: true,
      only_timed_out: true,
      sort: 'account_oldest',
      limit: 50,
      after: { user_id: ROLE_A, guild_joined_at: 1 },
    })
    expect(`${method} ${path}`).toBe(`POST /guilds/${GUILD}/members-search`)
    expect(body).toEqual({
      limit: 50,
      sort: 4,
      after: { user_id: ROLE_A, guild_joined_at: 1 },
      and_query: {
        usernames: { or_query: ['ali'] },
        role_ids: { and_query: [ROLE_A], or_query: [ROLE_B] },
        guild_joined_at: {
          range: {
            gte: Date.parse('2026-01-01T00:00:00Z'),
            lte: Date.parse('2026-02-01T00:00:00Z'),
          },
        },
        join_source_type: { or_query: [3] },
        source_invite_code: { or_query: ['abc'] },
        is_pending: false,
        did_rejoin: true,
        safety_signals: {
          unusual_account_activity: true,
          communication_disabled_until: { range: { gte: NOW } },
        },
      },
    })
  })

  it.each([
    ['joined_newest', 1],
    ['joined_oldest', 2],
    ['account_newest', 3],
    ['account_oldest', 4],
  ])('sends sort %s as %i', async (sort, type) => {
    const { body } = await filterMembers({ sort })
    expect(body.sort).toBe(type)
  })

  it('sends no safety signals when no flag filter is given or the only-now flags are false', async () => {
    const { body } = await filterMembers({ only_timed_out: false, only_unusual_dm_activity: false })
    expect(body).toEqual({ and_query: {} })
  })

  it('turns the index-not-ready answer into an error with the wait', async () => {
    await expect(
      filterMembers({}, () => ({
        message: 'Index not yet available',
        code: 110000,
        retry_after: 15,
      })),
    ).rejects.toThrow('Try again in 15 seconds.')
  })

  it('returns the search results as Discord sends them', async () => {
    const results = { guild_id: GUILD, members: [], page_result_count: 0, total_result_count: 0 }
    const { result } = await filterMembers({}, () => results)
    expect(result).toBe(results)
  })
})
