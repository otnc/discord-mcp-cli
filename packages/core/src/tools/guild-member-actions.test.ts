import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { RestClient } from '../rest/rest-client'
import { allTools } from './all-tools'
import { withoutGatewayStore } from './without-gateway-store'

const GUILD = '123456789012345678'
const CHANNEL = '223456789012345678'
const OPTION = '323456789012345678'

const FORM = {
  version: '2026-01-01T00:00:00.000000+00:00',
  form_fields: [
    { field_type: 'TERMS', label: 'Rules', values: ['Be nice'], required: true },
    { field_type: 'MULTIPLE_CHOICE', label: 'Pick', choices: ['a', 'b'], required: true },
    { field_type: 'TEXT_INPUT', label: 'Why', required: false },
  ],
}

/** Parses the input as the MCP server would and runs the tool against `respond`. */
const runTool = async (
  name: string,
  input: Record<string, unknown>,
  respond: (method: string, path: string) => unknown = () => undefined,
) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  const request = vi.fn(async (method: string, path: string, _options?: unknown) =>
    respond(method, path),
  )
  await tool.run(
    { request } as unknown as RestClient,
    z.object(tool.input).parse(input) as never,
    withoutGatewayStore('unused'),
  )
  return request.mock.calls
}

afterEach(() => {
  vi.useRealTimers()
})

describe('guild member actions of a user', () => {
  it('fills in the membership form with the responses, in order', async () => {
    const calls = await runTool(
      'discord_submit_join_request',
      { guild_id: GUILD, responses: [true, 1, null] },
      () => FORM,
    )
    expect(calls.map(([method, path]) => `${method} ${path}`)).toEqual([
      `GET /guilds/${GUILD}/member-verification`,
      `PUT /guilds/${GUILD}/requests/@me`,
    ])
    expect(calls[1][2]).toEqual({
      body: {
        version: FORM.version,
        form_fields: [
          { ...FORM.form_fields[0], response: true },
          { ...FORM.form_fields[1], response: 1 },
          { ...FORM.form_fields[2], response: null },
        ],
      },
    })
  })

  it('reads the membership form through an invite, with the guild object', async () => {
    const calls = await runTool('discord_get_member_verification', {
      guild_id: GUILD,
      invite_code: 'abc123',
      with_guild: true,
    })
    expect(calls).toEqual([
      [
        'GET',
        `/guilds/${GUILD}/member-verification`,
        { query: { invite_code: 'abc123', with_guild: true } },
      ],
    ])
  })

  it('passes the invite code when reading the form to submit it', async () => {
    const calls = await runTool(
      'discord_submit_join_request',
      { guild_id: GUILD, invite_code: 'abc123', responses: [true, 1, null] },
      () => FORM,
    )
    expect(calls[0]).toEqual([
      'GET',
      `/guilds/${GUILD}/member-verification`,
      { query: { invite_code: 'abc123' } },
    ])
  })

  it('refuses responses that do not match the form, naming its fields', async () => {
    await expect(
      runTool('discord_submit_join_request', { guild_id: GUILD, responses: [true] }, () => FORM),
    ).rejects.toThrow('The form has 3 fields (Rules; Pick; Why), so give 3 responses.')
  })

  it('answers onboarding for the first time with POST, and changes the answers with PUT', async () => {
    const first = await runTool('discord_answer_onboarding', {
      guild_id: GUILD,
      option_ids: [OPTION],
      first_time: true,
    })
    expect(first).toEqual([
      [
        'POST',
        `/guilds/${GUILD}/onboarding-responses`,
        { body: { onboarding_responses: [OPTION] } },
      ],
    ])
    const change = await runTool('discord_answer_onboarding', { guild_id: GUILD, option_ids: [] })
    expect(change[0].slice(0, 2)).toEqual(['PUT', `/guilds/${GUILD}/onboarding-responses`])
  })

  it('mutes one guild channel for a while through a channel override', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-01-01T00:00:00Z') })
    const calls = await runTool('discord_edit_channel_notifications', {
      guild_id: GUILD,
      channel_id: CHANNEL,
      muted: true,
      mute_minutes: 60,
      notifications: 'guild_default',
    })
    expect(calls).toEqual([
      [
        'PATCH',
        `/users/@me/guilds/${GUILD}/settings`,
        {
          body: {
            channel_overrides: {
              [CHANNEL]: {
                muted: true,
                mute_config: { selected_time_window: 3600, end_time: '2026-01-01T01:00:00.000Z' },
                message_notifications: 3,
                collapsed: undefined,
              },
            },
          },
        },
      ],
    ])
  })

  it('changes a DM through the private channel settings', async () => {
    const calls = await runTool('discord_edit_channel_notifications', {
      channel_id: CHANNEL,
      muted: false,
    })
    expect(calls[0].slice(0, 2)).toEqual(['PATCH', '/users/@me/guilds/@me/settings'])
  })

  it('refuses mute minutes without muting', async () => {
    await expect(
      runTool('discord_edit_channel_notifications', { channel_id: CHANNEL, mute_minutes: 5 }),
    ).rejects.toThrow('mute_minutes needs muted: true.')
  })

  it('turns highlights on and off with the levels Discord uses', async () => {
    const on = await runTool('discord_edit_guild_notifications', {
      guild_id: GUILD,
      highlights: 'on',
      mobile_push: false,
    })
    expect(on[0][2]).toMatchObject({ body: { notify_highlights: 2, mobile_push: false } })
    const off = await runTool('discord_edit_guild_notifications', {
      guild_id: GUILD,
      highlights: 'off',
    })
    expect(off[0][2]).toMatchObject({ body: { notify_highlights: 1 } })
  })

  it('marks and unmarks interest in an event', async () => {
    const path = `/guilds/${GUILD}/scheduled-events/${OPTION}/users/@me`
    const interested = await runTool('discord_set_event_interest', {
      guild_id: GUILD,
      event_id: OPTION,
      interested: true,
    })
    expect(interested).toEqual([['PUT', path]])
    const notInterested = await runTool('discord_set_event_interest', {
      guild_id: GUILD,
      event_id: OPTION,
      interested: false,
    })
    expect(notInterested).toEqual([['DELETE', path]])
  })
})
