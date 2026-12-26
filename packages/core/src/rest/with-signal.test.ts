import { describe, expect, it, vi } from 'vitest'
import type { RestClient } from './rest-client'
import { withSignal } from './with-signal'

describe('withSignal', () => {
  it('adds the signal to every request', async () => {
    const request = vi.fn(async () => undefined)
    const controller = new AbortController()
    await withSignal({ request } as RestClient, controller.signal).request('GET', '/users/@me')
    expect(request).toHaveBeenCalledWith('GET', '/users/@me', { signal: controller.signal })
  })

  it('keeps a request signal of its own: either aborting cancels', async () => {
    const seen: AbortSignal[] = []
    const request = vi.fn(
      async (_method: string, _path: string, options?: { signal?: AbortSignal }) => {
        if (options?.signal) seen.push(options.signal)
        return undefined
      },
    )
    const call = new AbortController()
    const own = new AbortController()
    const rest = withSignal({ request } as unknown as RestClient, call.signal)
    await rest.request('GET', '/users/@me', { signal: own.signal })
    expect(seen[0].aborted).toBe(false)
    call.abort()
    expect(seen[0].aborted).toBe(true)
  })
})
