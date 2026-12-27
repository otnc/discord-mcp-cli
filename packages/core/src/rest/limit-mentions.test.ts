import { describe, expect, it, vi } from 'vitest'
import { limitMentions, type MentionType } from './limit-mentions'
import type { RestClient } from './rest-client'

const sentOptions = async (
  allowed: readonly MentionType[],
  method: string,
  path: string,
  body?: unknown,
) => {
  const request = vi.fn(async (..._args: unknown[]) => undefined)
  await limitMentions({ request } as unknown as RestClient, new Set(allowed)).request(
    method,
    path,
    body === undefined ? undefined : { body },
  )
  return request.mock.calls[0]?.[2] as { body?: unknown } | undefined
}

describe('limitMentions', () => {
  it.each([
    ['a channel message', 'POST', '/channels/1/messages'],
    ['a message edit', 'PATCH', '/channels/1/messages/2'],
    ['a webhook message, by URL', 'POST', '/webhooks/1/token'],
    ['a webhook message, through a webhook profile', 'POST', ''],
    ['a webhook message edit, by URL', 'PATCH', '/webhooks/1/token/messages/2'],
    ['a webhook message edit, through a webhook profile', 'PATCH', '/messages/@original'],
    ['a lobby message', 'POST', '/lobbies/1/messages'],
    ['a message sent with a trailing slash', 'POST', '/channels/1/messages/'],
    ['a message sent with an encoded path', 'POST', '/channels/1/%6Dessages'],
  ])('lets %s ping only the allowed types', async (_, method, path) => {
    expect(await sentOptions(['users'], method, path, { content: '@everyone' })).toEqual({
      body: { content: '@everyone', allowed_mentions: { parse: ['users'], replied_user: true } },
    })
  })

  it('lets nothing ping, not even the author of the message replied to, when no type is allowed', async () => {
    expect(await sentOptions([], 'POST', '/channels/1/messages', { content: 'hi' })).toEqual({
      body: { content: 'hi', allowed_mentions: { parse: [], replied_user: false } },
    })
  })

  it('narrows allowed_mentions the caller sent to the allowed types', async () => {
    const options = await sentOptions(['users'], 'POST', '/channels/1/messages', {
      content: 'hi',
      allowed_mentions: {
        parse: ['everyone', 'users'],
        roles: ['3'],
        replied_user: false,
      },
    })
    expect(options).toEqual({
      body: {
        content: 'hi',
        allowed_mentions: { parse: ['users'], roles: undefined, replied_user: false },
      },
    })
  })

  it('turns off the reply ping the caller asked for when users may not be pinged', async () => {
    const options = await sentOptions(['roles'], 'POST', '/channels/1/messages', {
      allowed_mentions: { users: ['3'], replied_user: true },
    })
    expect(options).toEqual({
      body: { allowed_mentions: { users: undefined, replied_user: false } },
    })
  })

  it('keeps the user and role IDs the caller listed when their types are allowed', async () => {
    const options = await sentOptions(['users', 'roles'], 'POST', '/channels/1/messages', {
      allowed_mentions: { users: ['3'], roles: ['4'] },
    })
    expect(options).toEqual({
      body: { allowed_mentions: { users: ['3'], roles: ['4'] } },
    })
  })

  it('limits the first message of a forum post', async () => {
    expect(
      await sentOptions([], 'POST', '/channels/1/threads', {
        name: 'post',
        message: { content: '@everyone' },
      }),
    ).toEqual({
      body: {
        name: 'post',
        message: { content: '@everyone', allowed_mentions: { parse: [], replied_user: false } },
      },
    })
  })

  it('leaves a thread without a first message as it is', async () => {
    expect(await sentOptions([], 'POST', '/channels/1/threads', { name: 'a', type: 11 })).toEqual({
      body: { name: 'a', type: 11 },
    })
  })

  it.each([
    ['a message reply', 4],
    ['a message update', 7],
  ])('limits %s to an interaction', async (_, type) => {
    expect(
      await sentOptions([], 'POST', '/interactions/1/token/callback', {
        type,
        data: { content: '@everyone' },
      }),
    ).toEqual({
      body: {
        type,
        data: { content: '@everyone', allowed_mentions: { parse: [], replied_user: false } },
      },
    })
  })

  it('leaves interaction responses that are not messages, such as a modal, as they are', async () => {
    const modal = { type: 9, data: { custom_id: 'm', title: 'M', components: [] } }
    expect(await sentOptions([], 'POST', '/interactions/1/token/callback', modal)).toEqual({
      body: modal,
    })
  })

  it.each([
    ['a read', 'GET', '/channels/1/messages'],
    ['a webhook read through a webhook profile', 'GET', ''],
    ['a channel edit', 'PATCH', '/channels/1'],
  ])('leaves %s as it is', async (_, method, path) => {
    expect(await sentOptions([], method, path, { content: 'x' })).toEqual({
      body: { content: 'x' },
    })
  })

  it.each([
    ['a Slack-compatible webhook message, by URL', '/webhooks/1/token/slack'],
    ['a GitHub webhook event, by URL', '/webhooks/1/token/github'],
    ['a Slack-compatible webhook message, through a webhook profile', '/slack'],
    ['a GitHub webhook event, through a webhook profile', '/github'],
  ])('refuses %s while mention limits are set, without sending it', async (_, path) => {
    const request = vi.fn(async (..._args: unknown[]) => undefined)
    const rest = limitMentions({ request } as unknown as RestClient, new Set<MentionType>([]))
    expect(() => rest.request('POST', path, { body: { text: '<!everyone>' } })).toThrow(
      /cannot be limited by allowed mentions/,
    )
    expect(request).not.toHaveBeenCalled()
  })

  it('refuses a Slack-compatible webhook message when only some types are allowed', async () => {
    const request = vi.fn(async (..._args: unknown[]) => undefined)
    const rest = limitMentions(
      { request } as unknown as RestClient,
      new Set<MentionType>(['users', 'roles']),
    )
    expect(() => rest.request('POST', '/slack', { body: { text: '<!everyone>' } })).toThrow(
      /cannot be limited by allowed mentions/,
    )
    expect(request).not.toHaveBeenCalled()
  })

  it.each([
    ['a Slack-compatible webhook message', '/webhooks/1/token/slack'],
    ['a GitHub webhook event', '/github'],
  ])('leaves %s as it is when every type is allowed', async (_, path) => {
    expect(
      await sentOptions(['users', 'roles', 'everyone'], 'POST', path, { text: '<!everyone>' }),
    ).toEqual({ body: { text: '<!everyone>' } })
  })
})
