import { CircuitOpenError } from './errors'

const INVALID_REQUEST_WINDOW_MS = 10 * 60 * 1000

export type CircuitBreakerOptions = {
  /** 401 (other than a rejected token), 403 and 429 responses allowed within ten minutes before the circuit opens. */
  invalidRequestLimit?: number
}

/**
 * Guards against Discord's invalid request limit (10,000 responses of 401,
 * 403 or 429 in ten minutes earn a temporary IP ban). A 401 rejecting the
 * token, with error code 0 or no code, opens the circuit at once, since every
 * later request with the same token fails the same way. A 401 with another
 * code, such as 50001 for a route the token type may not use, counts like a
 * 403. Those and 429 open it when `invalidRequestLimit` is reached within ten minutes.
 * 429 responses with the `shared` scope do not count, as Discord excludes them.
 * Once open, the circuit stays open for the life of the client.
 *
 * @example
 * const breaker = createCircuitBreaker()
 * breaker.assertClosed()
 * breaker.record(response.status, response.headers.get('x-ratelimit-scope'), errorBody.code)
 */
export const createCircuitBreaker = ({
  invalidRequestLimit = 1000,
}: CircuitBreakerOptions = {}) => {
  const invalidRequestTimes: number[] = []
  let openReason: string | undefined

  const record = (status: number, scope: string | null, errorCode?: number) => {
    if (status === 401 && (errorCode === undefined || errorCode === 0)) {
      openReason = 'Discord rejected the token (401). Check the credentials of this profile.'
      return
    }
    if (status !== 401 && status !== 403 && !(status === 429 && scope !== 'shared')) return

    const now = Date.now()
    invalidRequestTimes.push(now)
    while (invalidRequestTimes[0] <= now - INVALID_REQUEST_WINDOW_MS) invalidRequestTimes.shift()
    if (invalidRequestTimes.length >= invalidRequestLimit) {
      openReason = `${invalidRequestTimes.length} requests were rejected with 401, 403 or 429 within ten minutes.`
    }
  }

  const assertClosed = () => {
    if (openReason !== undefined) {
      throw new CircuitOpenError(`Stopped sending requests to Discord: ${openReason}`)
    }
  }

  return { record, assertClosed }
}
