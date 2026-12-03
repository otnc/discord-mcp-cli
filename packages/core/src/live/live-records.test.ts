import { describe, expect, it } from 'vitest'
import { type LiveRecords, recordVerified, verifiedRoutes } from './live-records'

const createThread = {
  routes: [
    'POST /channels/{channel_id}/messages/{message_id}/threads',
    'POST /channels/{channel_id}/threads',
  ] as const,
}

describe('verifiedRoutes', () => {
  it('names the declared routes that a request matched with a 2xx answer', () => {
    expect(
      verifiedRoutes(createThread, [
        {
          method: 'POST',
          url: 'https://discord.com/api/v10/channels/1/messages/2/threads',
          status: 201,
        },
      ]),
    ).toEqual(['POST /channels/{channel_id}/messages/{message_id}/threads'])
  })

  it('leaves out routes that were answered with an error', () => {
    expect(
      verifiedRoutes(createThread, [
        { method: 'POST', url: 'https://discord.com/api/v10/channels/1/threads', status: 403 },
      ]),
    ).toEqual([])
  })

  it('matches webhook URLs, which have no API version, and ignores the query', () => {
    const executeWebhook = { routes: ['POST /webhooks/{webhook_id}/{webhook_token}'] as const }
    expect(
      verifiedRoutes(executeWebhook, [
        { method: 'POST', url: 'https://discord.com/api/webhooks/1/abc?wait=true', status: 200 },
      ]),
    ).toEqual(['POST /webhooks/{webhook_id}/{webhook_token}'])
  })

  it('does not count a request with another method', () => {
    const getChannel = { routes: ['GET /channels/{channel_id}'] as const }
    expect(
      verifiedRoutes(getChannel, [
        { method: 'PATCH', url: 'https://discord.com/api/v10/channels/1', status: 200 },
      ]),
    ).toEqual([])
  })
})

describe('recordVerified', () => {
  const existing: LiveRecords = {
    $comment: 'kept',
    routes: {
      'GET /users/@me': {
        tool: 'discord_get_current_user',
        profile: 'bot',
        verified: '2026-11-01',
      },
      'POST /channels/{channel_id}/messages': {
        tool: 'discord_send_message',
        profile: 'bot',
        verified: '2026-11-01',
      },
    },
  }

  it('updates the routes of this run, keeps the others, and sorts them', () => {
    const records = recordVerified(
      existing,
      [
        {
          route: 'POST /channels/{channel_id}/messages',
          tool: 'discord_send_message',
          profile: 'user',
        },
        { route: 'GET /guilds/{guild_id}', tool: 'discord_get_guild', profile: 'bot' },
      ],
      '2026-12-03',
    )
    expect(records).toEqual({
      $comment: 'kept',
      routes: {
        'GET /guilds/{guild_id}': {
          tool: 'discord_get_guild',
          profile: 'bot',
          verified: '2026-12-03',
        },
        'GET /users/@me': {
          tool: 'discord_get_current_user',
          profile: 'bot',
          verified: '2026-11-01',
        },
        'POST /channels/{channel_id}/messages': {
          tool: 'discord_send_message',
          profile: 'user',
          verified: '2026-12-03',
        },
      },
    })
    expect(Object.keys(records.routes)).toEqual([
      'GET /guilds/{guild_id}',
      'GET /users/@me',
      'POST /channels/{channel_id}/messages',
    ])
  })
})
