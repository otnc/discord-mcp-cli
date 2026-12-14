import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const USER = '323456789012345678'
const APP = '423456789012345678'
const START = '2030-01-07T10:00:00.000Z'
const PNG = 'data:image/png;base64,iVBORw0KGgo='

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

describe('invite fields', () => {
  it.each([
    ['stream', { target_user_id: USER }, { target_type: 1, target_user_id: USER }],
    [
      'embedded_application',
      { target_application_id: APP },
      { target_type: 2, target_application_id: APP },
    ],
  ])('invites to a %s', async (target_type, target, expected) => {
    expect(
      await sentBody('discord_create_invite', { channel_id: CHANNEL, target_type, ...target }),
    ).toEqual(expected)
  })

  it.each([
    ['a stream without target_user_id', { target_type: 'stream' }],
    ['an activity without target_application_id', { target_type: 'embedded_application' }],
    ['a target without target_type', { target_user_id: USER }],
  ])('refuses %s', async (_, input) => {
    await expect(
      sentBody('discord_create_invite', { channel_id: CHANNEL, ...input }),
    ).rejects.toThrow('target_type')
  })

  it('gives roles on joining and limits the invite to some users', async () => {
    expect(
      await sentBody('discord_create_invite', {
        channel_id: CHANNEL,
        role_ids: [APP],
        target_user_ids: [USER],
      }),
    ).toEqual({ role_ids: [APP], target_user_ids: [USER] })
  })
})

describe('event fields', () => {
  it('repeats an event weekly from its start time, with a cover image', async () => {
    expect(
      await sentBody('discord_create_event', {
        guild_id: GUILD,
        name: 'Standup',
        kind: 'voice',
        channel_id: CHANNEL,
        start_time: START,
        image: PNG,
        recurrence_rule: { frequency: 'weekly', interval: 2, by_weekday: ['monday', 'friday'] },
      }),
    ).toMatchObject({
      image: PNG,
      recurrence_rule: { start: START, frequency: 2, interval: 2, by_weekday: [0, 4] },
    })
  })

  it('repeats an event on the nth weekday or on a date of the year', async () => {
    const recurrence = async (recurrence_rule: Record<string, unknown>) =>
      (
        (await sentBody('discord_create_event', {
          guild_id: GUILD,
          name: 'Meetup',
          kind: 'voice',
          channel_id: CHANNEL,
          start_time: START,
          recurrence_rule,
        })) as { recurrence_rule: unknown }
      ).recurrence_rule
    expect(
      await recurrence({ frequency: 'monthly', by_n_weekday: [{ n: 1, day: 'monday' }] }),
    ).toEqual({ start: START, frequency: 1, by_n_weekday: [{ n: 1, day: 0 }] })
    expect(
      await recurrence({ frequency: 'yearly', by_month: ['january'], by_month_day: [7] }),
    ).toEqual({ start: START, frequency: 0, by_month: [1], by_month_day: [7] })
  })

  it('needs start_time to change the recurrence of an event, and clears it with null', async () => {
    await expect(
      sentBody('discord_edit_event', {
        guild_id: GUILD,
        event_id: CHANNEL,
        recurrence_rule: { frequency: 'daily' },
      }),
    ).rejects.toThrow('recurrence_rule needs start_time')
    expect(
      await sentBody('discord_edit_event', {
        guild_id: GUILD,
        event_id: CHANNEL,
        recurrence_rule: null,
        image: null,
      }),
    ).toMatchObject({ recurrence_rule: null, image: null })
  })
})
