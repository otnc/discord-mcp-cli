import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { allTools } from './all-tools'

const ID = '123456789012345678'
const PNG = 'data:image/png;base64,iVBORw0KGgo='
const MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAA='
const longUrl = (length: number) => `https://example.com/${'a'.repeat(length)}`
const ids = (count: number) => Array.from({ length: count }, () => ID)

const parses = (name: string, input: Record<string, unknown>) => {
  const tool = allTools.find((candidate) => candidate.name === name)
  if (!tool) throw new Error(`No tool ${name}`)
  return z.object(tool.input).safeParse(input).success
}

describe('input limits from the OpenAPI spec', () => {
  it.each([
    ['discord_search_messages', { guild_id: ID, has: Array(19).fill('image') }],
    ['discord_edit_member', { guild_id: ID, user_id: ID, roles: ids(351) }],
    [
      'discord_add_guild_member',
      { guild_id: ID, user_id: ID, access_token: 'token', roles: ids(251) },
    ],
    [
      'discord_edit_onboarding',
      {
        guild_id: ID,
        prompts: Array.from({ length: 16 }, () => ({
          id: ID,
          title: 'Prompt',
          options: [{ title: 'Option' }],
        })),
      },
    ],
    ['discord_edit_onboarding', { guild_id: ID, default_channel_ids: ids(501) }],
    ['discord_add_invite_target_users', { code: 'abc123', user_ids: ids(1001) }],
    ['discord_remove_invite_target_users', { code: 'abc123', user_ids: ids(1001) }],
    ['discord_create_emoji', { guild_id: ID, name: 'a'.repeat(33), image: PNG }],
    ['discord_edit_emoji', { guild_id: ID, emoji_id: ID, name: 'a'.repeat(33) }],
    ['discord_create_application_emoji', { application_id: ID, name: 'a'.repeat(33), image: PNG }],
    ['discord_edit_application_emoji', { application_id: ID, emoji_id: ID, name: 'a'.repeat(33) }],
    [
      'discord_create_sound',
      { guild_id: ID, name: 'sound', sound: MP3, emoji_name: 'a'.repeat(33) },
    ],
    ['discord_edit_sound', { guild_id: ID, sound_id: ID, emoji_name: 'a'.repeat(33) }],
    [
      'discord_create_automod_rule',
      {
        guild_id: ID,
        name: 'rule',
        trigger_type: 'keyword',
        actions: Array.from({ length: 6 }, () => ({ type: 1 })),
      },
    ],
    [
      'discord_edit_automod_rule',
      { guild_id: ID, rule_id: ID, actions: Array.from({ length: 6 }, () => ({ type: 1 })) },
    ],
    ['discord_execute_webhook', { avatar_url: longUrl(2048) }],
    ['discord_execute_slack_webhook', { icon_url: longUrl(2048) }],
    ['discord_edit_application', { interactions_endpoint_url: longUrl(2048) }],
    ['discord_edit_application', { role_connections_verification_url: longUrl(2048) }],
    ['discord_edit_application', { custom_install_url: longUrl(2048) }],
    ['discord_edit_application', { event_webhooks_url: longUrl(2048) }],
    ['discord_create_lobby', { name: 'a'.repeat(101) }],
    ['discord_create_lobby', { override_event_webhooks_url: longUrl(512) }],
    ['discord_join_lobby', { secret: 'secret', name: 'a'.repeat(101) }],
    ['discord_edit_lobby', { lobby_id: ID, name: 'a'.repeat(101) }],
    ['discord_edit_lobby', { lobby_id: ID, override_event_webhooks_url: longUrl(512) }],
  ])('refuses an over-limit input to %s', (name, input) => {
    expect(parses(name, input)).toBe(false)
  })

  it.each([
    ['discord_search_messages', { guild_id: ID, has: Array(18).fill('image') }],
    ['discord_edit_member', { guild_id: ID, user_id: ID, roles: ids(350) }],
    [
      'discord_add_guild_member',
      { guild_id: ID, user_id: ID, access_token: 'token', roles: ids(250) },
    ],
    ['discord_add_invite_target_users', { code: 'abc123', user_ids: ids(1000) }],
    ['discord_create_lobby', { name: 'a'.repeat(100) }],
    ['discord_join_lobby', { secret: 'secret', name: 'a'.repeat(100) }],
  ])('accepts an at-limit input to %s', (name, input) => {
    expect(parses(name, input)).toBe(true)
  })

  it('leaves the DM search has filter without the guild limit', () => {
    expect(
      parses('discord_search_dm_messages', { channel_id: ID, has: Array(19).fill('image') }),
    ).toBe(true)
  })
})
