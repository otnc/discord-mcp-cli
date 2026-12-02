import { describe, expect, it } from 'vitest'
import { fetchClientBuildNumber } from './fetch-client-build-number'

const answering = (response: Response) => async () => response

describe('fetchClientBuildNumber', () => {
  it('reads BUILD_NUMBER from the login page', async () => {
    const page =
      '<script nonce="x">window.GLOBAL_ENV = {"API_VERSION":9,"BUILD_NUMBER": "684718","X":1}</script>'
    await expect(fetchClientBuildNumber(answering(new Response(page)))).resolves.toBe(684718)
  })

  it('rejects when the page no longer embeds the number', async () => {
    await expect(fetchClientBuildNumber(answering(new Response('<html></html>')))).rejects.toThrow(
      /no longer embeds BUILD_NUMBER/,
    )
  })

  it('rejects an error status', async () => {
    await expect(
      fetchClientBuildNumber(answering(new Response('', { status: 503 }))),
    ).rejects.toThrow(/answered 503/)
  })
})
