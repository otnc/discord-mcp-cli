import { describe, expect, it, vi } from 'vitest'
import { CaptchaRequiredError } from '../rest/errors'
import { sendInParts } from './send-in-parts'

const long = `${'a'.repeat(1500)}\n${'b'.repeat(1500)}\n${'c'.repeat(10)}`

describe('sendInParts', () => {
  it('sends each part in order, with the first and last fields on their parts', async () => {
    const post = vi.fn(async (body: Record<string, unknown>, _isLast: boolean) => ({
      id: String(body.content).at(0),
    }))
    const sent = await sendInParts(post, {
      content: long,
      every: { username: 'hook' },
      first: { message_reference: { message_id: '1' } },
      last: { embeds: [{ title: 'end' }] },
    })
    expect(post.mock.calls.map(([body]) => body)).toEqual([
      { username: 'hook', message_reference: { message_id: '1' }, content: 'a'.repeat(1500) },
      {
        username: 'hook',
        embeds: [{ title: 'end' }],
        content: `${'b'.repeat(1500)}\n${'c'.repeat(10)}`,
      },
    ])
    expect(post.mock.calls.map(([, isLast]) => isLast)).toEqual([false, true])
    expect(sent).toEqual([{ id: 'a' }, { id: 'b' }])
  })

  it('sends one message with every field when there is no content', async () => {
    const post = vi.fn(async () => ({ id: '1' }))
    await sendInParts(post, { first: { a: 1 }, last: { embeds: [] } })
    expect(post.mock.calls).toEqual([[{ a: 1, embeds: [], content: undefined }, true]])
  })

  it('says how many parts went out when a later part fails', async () => {
    const post = vi
      .fn<(body: Record<string, unknown>) => Promise<unknown>>()
      .mockResolvedValueOnce({ id: '1' })
      .mockRejectedValueOnce(new Error('POST /channels/1/messages failed with 403: Missing Access'))
    await expect(sendInParts(post, { content: long })).rejects.toThrow(
      'Sent 1 of 2 parts before this error: POST /channels/1/messages failed with 403: Missing Access',
    )
  })

  it('passes the original error on when nothing was sent', async () => {
    const captcha = new CaptchaRequiredError('POST /channels/1/messages', 400, 'hcaptcha')
    const post = vi.fn(async () => Promise.reject(captcha))
    await expect(sendInParts(post, { content: long })).rejects.toBe(captcha)
    expect(post).toHaveBeenCalledTimes(1)
  })
})
