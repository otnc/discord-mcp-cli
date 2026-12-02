import { createSecret } from '../secret'

const WEBHOOK_HOSTS = new Set([
  'discord.com',
  'ptb.discord.com',
  'canary.discord.com',
  'discordapp.com',
])
const WEBHOOK_PATH = /^\/api(?:\/v\d+)?\/webhooks\/(\d+)\/([\w-]+)\/?$/

/**
 * Splits a Discord webhook URL into its ID and token. Accepts the URL forms
 * Discord hands out, with or without an API version segment.
 *
 * Throws when the URL is not a Discord webhook URL. The message never includes
 * the URL, because the URL itself is the credential.
 *
 * @example
 * const { id, token } = parseWebhookUrl('https://discord.com/api/webhooks/123/abc')
 * id // => '123'
 */
export const parseWebhookUrl = (text: string) => {
  const url = URL.parse(text)
  const match =
    url?.protocol === 'https:' && WEBHOOK_HOSTS.has(url.hostname) && !url.search
      ? WEBHOOK_PATH.exec(url.pathname)
      : null
  if (!match) {
    throw new Error('Webhook URL must look like https://discord.com/api/webhooks/{id}/{token}')
  }
  const [, id, token] = match
  return { id, token: createSecret(token) }
}
