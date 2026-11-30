/**
 * Errors raised by the CleanMail API client.
 *
 * The API answers a refusal with a JSON body of the shape
 * `{ "error": "...", "code": "..." }`. `code` is the stable, machine-readable
 * part (`DAILY_LIMIT_EXCEEDED`, `INVALID_KEY`, `RATE_LIMIT`, ...) - prefer it
 * over the human-readable message.
 */
export class CleanMailError extends Error {
  /** HTTP status code of the response. */
  readonly status: number;
  /** Machine-readable error code, when the API supplied one. */
  readonly code?: string;
  /** The parsed response body, when it was JSON. */
  readonly body?: unknown;
  /** The HTTP method and path that failed, e.g. `POST /api/verify`. */
  readonly request: string;

  constructor(args: {
    status: number;
    message: string;
    code?: string;
    body?: unknown;
    request: string;
  }) {
    super(args.message);
    this.name = 'CleanMailError';
    this.status = args.status;
    this.code = args.code;
    this.body = args.body;
    this.request = args.request;
  }

  /** True when the API key was missing or refused. */
  get isAuthError(): boolean {
    return this.status === 401 || this.status === 403;
  }

  /** True when a rate limit or the daily quota stopped the request. */
  get isRateLimited(): boolean {
    return this.status === 429;
  }
}
