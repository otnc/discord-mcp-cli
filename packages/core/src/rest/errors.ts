/** Base class for every error the REST client throws. */
export class DiscordRestError extends Error {
  override name = 'DiscordRestError'
}

/**
 * Discord answered with an error status. `code` and `errors` come from the
 * JSON error body when there is one. `route` is the masked route key, such as
 * `POST /channels/1/messages`.
 */
export class DiscordApiError extends DiscordRestError {
  override name = 'DiscordApiError'

  constructor(
    readonly route: string,
    readonly status: number,
    readonly code: number | undefined,
    readonly errors: unknown,
    message: string,
  ) {
    super(
      `${route} failed with ${status}${code === undefined ? '' : ` (code ${code})`}: ${message}`,
    )
  }
}

/**
 * The client stopped sending requests after repeated 401, 403 or 429
 * responses, to stay clear of Discord's invalid request limit.
 */
export class CircuitOpenError extends DiscordRestError {
  override name = 'CircuitOpenError'
}
