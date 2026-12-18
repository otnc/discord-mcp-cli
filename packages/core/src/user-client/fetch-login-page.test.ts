import { describe, expect, it } from 'vitest'
import { fetchLoginPage } from './fetch-login-page'

const answering = (response: Response) => async () => response

const PAGE =
  '<script nonce="x">window.GLOBAL_ENV = {"API_VERSION":9,"BUILD_NUMBER": "684718","X":1}</script>'

describe('fetchLoginPage', () => {
  it('reads BUILD_NUMBER and sends back the name and value of each cookie the page sets', async () => {
    const headers = new Headers()
    headers.append(
      'Set-Cookie',
      '__dcfduid=aaa; Expires=Sat, 18 Dec 2027 00:00:00 GMT; Max-Age=31536000; Secure; HttpOnly; Path=/; SameSite=Lax',
    )
    headers.append('Set-Cookie', '__sdcfduid=bbb; Secure; HttpOnly; Path=/')
    await expect(fetchLoginPage(answering(new Response(PAGE, { headers })))).resolves.toEqual({
      clientBuildNumber: 684718,
      cookie: '__dcfduid=aaa; __sdcfduid=bbb',
    })
  })

  it('leaves the cookie out when the page sets none', async () => {
    await expect(fetchLoginPage(answering(new Response(PAGE)))).resolves.toEqual({
      clientBuildNumber: 684718,
      cookie: undefined,
    })
  })

  it('rejects when the page no longer embeds the number', async () => {
    await expect(fetchLoginPage(answering(new Response('<html></html>')))).rejects.toThrow(
      /no longer embeds BUILD_NUMBER/,
    )
  })

  it('rejects an error status', async () => {
    await expect(fetchLoginPage(answering(new Response('', { status: 503 })))).rejects.toThrow(
      /answered 503/,
    )
  })
})
