import { describe, expect, it } from 'vitest'
import { parseWebhookUrl } from './parse-webhook-url'

describe('parseWebhookUrl', () => {
  it.each([
    'https://discord.com/api/webhooks/123456789012345678/tok-EN_1',
    'https://discord.com/api/v10/webhooks/123456789012345678/tok-EN_1',
    'https://discordapp.com/api/webhooks/123456789012345678/tok-EN_1',
    'https://canary.discord.com/api/webhooks/123456789012345678/tok-EN_1',
    'https://ptb.discord.com/api/webhooks/123456789012345678/tok-EN_1/',
  ])('splits %s into ID and token', (url) => {
    const { id, token } = parseWebhookUrl(url)
    expect(id).toBe('123456789012345678')
    expect(token.reveal()).toBe('tok-EN_1')
  })

  it.each([
    ['plain HTTP', 'http://discord.com/api/webhooks/1/tok'],
    ['another host', 'https://example.com/api/webhooks/1/tok'],
    ['a look-alike host', 'https://discord.com.evil.test/api/webhooks/1/tok'],
    ['a non-numeric ID', 'https://discord.com/api/webhooks/abc/tok'],
    ['a missing token', 'https://discord.com/api/webhooks/1'],
    ['a message path', 'https://discord.com/api/webhooks/1/tok/messages/2'],
    ['a query string', 'https://discord.com/api/webhooks/1/tok?wait=true'],
    ['text that is not a URL', 'discord.com/api/webhooks/1/tok'],
  ])('rejects %s', (_, url) => {
    expect(() => parseWebhookUrl(url)).toThrow(/^Webhook URL must look like/)
  })

  it('does not echo the URL when rejecting it', () => {
    expect(() => parseWebhookUrl('https://example.com/api/webhooks/1/sup3r-secret')).not.toThrow(
      /sup3r-secret/,
    )
  })
})
