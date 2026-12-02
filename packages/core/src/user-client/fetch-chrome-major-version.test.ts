import { describe, expect, it } from 'vitest'
import { fetchChromeMajorVersion } from './fetch-chrome-major-version'

const answering = (response: Response) => async () => response

describe('fetchChromeMajorVersion', () => {
  it('returns the major version of the newest stable release', async () => {
    const body = {
      versions: [
        {
          name: 'chrome/platforms/win/channels/stable/versions/159.0.8154.59',
          version: '159.0.8154.59',
        },
      ],
      nextPageToken: 'x',
    }
    await expect(fetchChromeMajorVersion(answering(Response.json(body)))).resolves.toBe(159)
  })

  it.each([
    ['no versions', { versions: [] }],
    ['a version that is not dotted numbers', { versions: [{ version: 'canary' }] }],
  ])('rejects a response with %s', async (_, body) => {
    await expect(fetchChromeMajorVersion(answering(Response.json(body)))).rejects.toThrow()
  })

  it('rejects an error status', async () => {
    await expect(
      fetchChromeMajorVersion(answering(new Response('', { status: 500 }))),
    ).rejects.toThrow(/answered 500/)
  })
})
