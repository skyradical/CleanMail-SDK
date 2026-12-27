import type { operations } from './types.js';
import { CleanMailError } from './errors.js';
import { SDK_VERSION } from './version.js';

/** The 200 response body of one operation, straight from the published spec. */
export type Ok<K extends keyof operations> =
  operations[K] extends { responses: { 200: { content: { 'application/json': infer J } } } }
    ? J
    : operations[K] extends { responses: { 200: infer R } }
      ? R
      : unknown;

/** The JSON request body of one operation, straight from the published spec. */
export type Body<K extends keyof operations> =
  operations[K] extends { requestBody: { content: { 'application/json': infer B } } }
    ? B
    : never;

/** How a route authenticates. */
export type Auth = 'apiKey' | 'session' | 'none';

export interface CleanMailOptions {
  /** API key (`X-API-Key`). Required by every `/api/*` route except the demo one. */
  apiKey?: string;
  /** Session token (`X-Session-Token`). Required by `/auth/me`. */
  sessionToken?: string;
  /** Base URL of the API. Defaults to `https://cleanmail.dev`. */
  baseUrl?: string;
  /** Request timeout in milliseconds. Defaults to 60000. */
  timeout?: number;
  /** Extra headers sent with every request. */
  headers?: Record<string, string>;
  /** Injectable fetch implementation, for tests. */
  fetch?: typeof globalThis.fetch;
  /** User agent sent with every request. */
  userAgent?: string;
}

export interface RequestOptions {
  /** Abort the request after this many milliseconds. */
  timeout?: number;
  /** Extra headers for this request only. */
  headers?: Record<string, string>;
}

interface InternalRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  auth: Auth;
  json?: unknown;
  form?: FormData;
  query?: Record<string, string | number | undefined>;
  /** Return the raw response text instead of parsing JSON. */
  raw?: boolean;
}

const DEFAULT_BASE_URL = 'https://cleanmail.dev';
// A check waits for a slot in the global ceiling before it is answered, and
// the slot wait is longer than the SMTP conversation itself. Thirty seconds
// was short enough to cut off a request that the server was about to
// answer.
const DEFAULT_TIMEOUT = 60_000;

/**
 * A client for the CleanMail email verification API.
 *
 * Every method is typed from the published OpenAPI 3.1 description, so a
 * change in the API that the SDK has not caught up with shows up as a type
 * error - and the contract test fails the build if the live API drifts.
 */
export class CleanMailClient {
  readonly baseUrl: string;
  readonly #apiKey?: string;
  readonly #sessionToken?: string;
  readonly #timeout: number;
  readonly #headers: Record<string, string>;
  readonly #fetch: typeof globalThis.fetch;
  readonly #userAgent: string;

  constructor(options: CleanMailOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.#apiKey = options.apiKey;
    this.#sessionToken = options.sessionToken;
    this.#timeout = options.timeout ?? DEFAULT_TIMEOUT;
    this.#headers = options.headers ?? {};
    this.#fetch = options.fetch ?? globalThis.fetch;
    // The version comes from the generated file, so the agent string the
    // service sees can never be a version this package is not. It used to
    // say "cleanmail-sdk/0.1.0" while the package was 0.1.12.
    this.#userAgent = options.userAgent ?? `cleanmail-sdk/${SDK_VERSION} (+https://cleanmail.dev)`;
  }

  /** A copy of this client with a different API key. */
  withApiKey(apiKey: string): CleanMailClient {
    return new CleanMailClient({
      apiKey,
      sessionToken: this.#sessionToken,
      baseUrl: this.baseUrl,
      timeout: this.#timeout,
      headers: this.#headers,
      fetch: this.#fetch,
      userAgent: this.#userAgent,
    });
  }

  /** A copy of this client with a different session token. */
  withSessionToken(sessionToken: string): CleanMailClient {
    return new CleanMailClient({
      apiKey: this.#apiKey,
      sessionToken,
      baseUrl: this.baseUrl,
      timeout: this.#timeout,
      headers: this.#headers,
      fetch: this.#fetch,
      userAgent: this.#userAgent,
    });
  }

  async #request<T>(req: InternalRequest, options: RequestOptions = {}): Promise<T> {
    const url = new URL(this.baseUrl + req.path);
    for (const [key, value] of Object.entries(req.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      accept: 'application/json',
      'user-agent': this.#userAgent,
      ...this.#headers,
      ...(options.headers ?? {}),
    };

    if (req.auth === 'apiKey') {
      if (!this.#apiKey) {
        throw new CleanMailError({
          status: 401,
          message: 'This route needs an API key. Pass apiKey to the client or set CLEANMAIL_API_KEY.',
          code: 'MISSING_API_KEY',
          request: `${req.method} ${req.path}`,
        });
      }
      headers['x-api-key'] = this.#apiKey;
    }
    if (req.auth === 'session') {
      if (!this.#sessionToken) {
        throw new CleanMailError({
          status: 401,
          message: 'This route needs a session token. Sign in with login() and pass the token to the client.',
          code: 'MISSING_SESSION_TOKEN',
          request: `${req.method} ${req.path}`,
        });
      }
      headers['x-session-token'] = this.#sessionToken;
    }

    let body: BodyInit | undefined;
    if (req.form) {
      body = req.form;
    } else if (req.json !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(req.json);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeout ?? this.#timeout);

    let response: Response;
    try {
      response = await this.#fetch(url, { method: req.method, headers, body, signal: controller.signal });
    } catch (cause) {
      const aborted = controller.signal.aborted;
      throw new CleanMailError({
        status: 0,
        message: aborted
          ? `The request timed out after ${options.timeout ?? this.#timeout}ms: ${req.method} ${req.path}`
          : `The request failed: ${req.method} ${req.path} (${(cause as Error)?.message ?? 'unknown error'})`,
        code: aborted ? 'ETIMEDOUT' : 'ENETWORK',
        request: `${req.method} ${req.path}`,
      });
    } finally {
      clearTimeout(timer);
    }

    const text = req.raw ? await response.text() : await response.text();

    if (!response.ok) {
      let parsed: unknown;
      let message = `HTTP ${response.status}`;
      let code: string | undefined;
      try {
        parsed = JSON.parse(text);
        const body = parsed as { error?: string; code?: string; message?: string };
        message = body.error ?? body.message ?? message;
        code = body.code;
      } catch {
        parsed = text;
      }
      throw new CleanMailError({
        status: response.status,
        message,
        code,
        body: parsed,
        request: `${req.method} ${req.path}`,
      });
    }

    if (req.raw) return text as unknown as T;
    if (!text) return undefined as unknown as T;
    return JSON.parse(text) as T;
  }

  // ---------------------------------------------------------------------
  // Verification
  // ---------------------------------------------------------------------

  /** Verify one address with the full check (MX, SPF, DMARC and a live SMTP probe). */
  async verifyEmail(body: Body<'verifyEmail'>, options?: RequestOptions): Promise<Ok<'verifyEmail'>> {
    return this.#request({ method: 'POST', path: '/api/verify', auth: 'apiKey', json: body }, options);
  }

  /** Verify one address with the faster check (no catch-all probe). */
  async quickVerifyEmail(body: Body<'quickVerifyEmail'>, options?: RequestOptions): Promise<Ok<'quickVerifyEmail'>> {
    return this.#request({ method: 'POST', path: '/api/verify/quick', auth: 'apiKey', json: body }, options);
  }

  /** Verify up to 500 addresses in one request. */
  async verifyBatch(body: Body<'verifyBatch'>, options?: RequestOptions): Promise<Ok<'verifyBatch'>> {
    return this.#request({ method: 'POST', path: '/api/verify/batch', auth: 'apiKey', json: body }, options);
  }

  /** Verify one address without an API key. Free and rate limited. */
  async demoVerifyEmail(body: Body<'demoVerifyEmail'>, options?: RequestOptions): Promise<Ok<'demoVerifyEmail'>> {
    return this.#request({ method: 'POST', path: '/api/demo/verify', auth: 'none', json: body }, options);
  }

  // ---------------------------------------------------------------------
  // Model Context Protocol
  // ---------------------------------------------------------------------

  /**
   * Call CleanMail through the Model Context Protocol (JSON-RPC 2.0).
   *
   * Send `initialize` first, then `tools/list` to see the tools, then
   * `tools/call` to use one. The tools are `verify_email` (one address) and
   * `check_domain` (the mail setup of a domain - DNS only).
   *
   * A verification through this route is the same check as `verifyEmail`:
   * the same rate limit, the same credit allowance and the same accounting.
   */
  async mcpCall(body: Body<'mcpCall'>, options?: RequestOptions): Promise<Ok<'mcpCall'>> {
    return this.#request({ method: 'POST', path: '/mcp', auth: 'apiKey', json: body }, options);
  }

  // ---------------------------------------------------------------------
  // Account, usage and deployment facts
  // ---------------------------------------------------------------------

  /** Current usage for the API key. */
  async getUsage(options?: RequestOptions): Promise<Ok<'getUsage'>> {
    return this.#request({ method: 'GET', path: '/api/usage', auth: 'apiKey' }, options);
  }

  /** The features this deployment publishes. */
  async getFeatures(options?: RequestOptions): Promise<Ok<'getFeatures'>> {
    return this.#request({ method: 'GET', path: '/api/features', auth: 'none' }, options);
  }

  // ---------------------------------------------------------------------
  // Search the published documentation
  // ---------------------------------------------------------------------

  /**
   * Ask the published documentation a question and get the matching
   * passages.
   *
   * No API key is needed: it is a read-only lookup over an in-memory index
   * of the published pages, so it writes nothing and spends no allowance.
   * The question may be at most 200 characters, and the answer holds up to
   * 8 passages.
   *
   * `format: 'json'` (the default here) returns the passages as data -
   * `{ query, count, results: [{ title, url, snippet, score }] }`.
   * `format: 'markdown'` returns them as Markdown text, which is what an
   * agent reads.
   */
  async searchDocs(
    query: string,
    options?: RequestOptions & { format?: 'markdown' | 'json' },
  ): Promise<Ok<'searchDocs'> | string> {
    const format = options?.format ?? 'json';
    return this.#request(
      {
        method: 'GET',
        path: '/.well-known/search',
        auth: 'none',
        raw: format === 'markdown',
        query: { q: query, format },
      },
      options,
    );
  }

  /**
   * Ask the published documentation a question, with the question in the
   * request body.
   *
   * This is the POST form of `searchDocs`. The GET form carries the
   * question in the query string; the POST form keeps it in the body,
   * which is the better shape for a question that may contain characters
   * a URL does not like. The answer is the same either way.
   */
  async searchDocsPost(body: Body<'searchDocsPost'>, options?: RequestOptions): Promise<Ok<'searchDocsPost'>> {
    return this.#request({ method: 'POST', path: '/.well-known/search', auth: 'none', json: body }, options);
  }

  /** Check whether an API key is valid, and what it may do. */
  async inspectApiKey(key: string, options?: RequestOptions): Promise<Ok<'inspectApiKey'>> {
    return this.#request({ method: 'GET', path: `/api/key/${encodeURIComponent(key)}`, auth: 'none' }, options);
  }

  /** Liveness check. */
  async health(options?: RequestOptions): Promise<Ok<'health'>> {
    return this.#request({ method: 'GET', path: '/health', auth: 'none' }, options);
  }

  // ---------------------------------------------------------------------
  // Service status
  // ---------------------------------------------------------------------

  /**
   * The machine-readable health of the service.
   *
   * `ok`, `degraded` or `down`, with whatever is open. It carries no
   * customer data and needs no API key.
   */
  async supportStatus(options?: RequestOptions): Promise<Ok<'supportStatus'>> {
    return this.#request({ method: 'GET', path: '/api/support/status', auth: 'none' }, options);
  }

  /**
   * The same health answer as plain text: one line per open alert, or
   * `ok - nothing is open`.
   *
   * This route answers text, not JSON, so the answer comes back as a
   * string.
   */
  async supportStatusText(options?: RequestOptions): Promise<Ok<'supportStatusText'> | string> {
    return this.#request({ method: 'GET', path: '/api/support/status.txt', auth: 'none', raw: true }, options);
  }

  // ---------------------------------------------------------------------
  // Extracting addresses
  // ---------------------------------------------------------------------

  /**
   * Pull the email addresses out of a block of text.
   *
   * This FINDS addresses; it does not check them. Use `verifyEmail` for
   * that - this call never talks to a mail server.
   */
  async extractEmails(body: Body<'extractEmails'>, options?: RequestOptions): Promise<Ok<'extractEmails'>> {
    return this.#request({ method: 'POST', path: '/api/extract', auth: 'apiKey', json: body }, options);
  }

  /**
   * Pull the addresses out of a text without an API key.
   *
   * This is the free path, and it is rate limited per network address.
   * Like `extractEmails`, it only finds addresses - it does not check
   * them.
   */
  async demoExtractEmails(
    body: Body<'demoExtractEmails'>,
    options?: RequestOptions,
  ): Promise<Ok<'demoExtractEmails'>> {
    return this.#request({ method: 'POST', path: '/api/demo/extract', auth: 'none', json: body }, options);
  }

  // ---------------------------------------------------------------------
  // GitHub sign-in
  // ---------------------------------------------------------------------

  /**
   * Whether this deployment has the GitHub sign-in door open.
   *
   * A client asks this before it offers a GitHub button, so the button is
   * never rendered and then taken away.
   */
  async githubAuthStatus(options?: RequestOptions): Promise<Ok<'githubAuthStatus'>> {
    return this.#request({ method: 'GET', path: '/auth/github/status', auth: 'none' }, options);
  }

  // ---------------------------------------------------------------------
  // Webhooks
  // ---------------------------------------------------------------------

  /** List the webhooks registered for this API key. */
  async listWebhooks(options?: RequestOptions): Promise<Ok<'listWebhooks'>> {
    return this.#request({ method: 'GET', path: '/api/webhooks', auth: 'apiKey' }, options);
  }

  /** Register a webhook. */
  async registerWebhook(body: Body<'registerWebhook'>, options?: RequestOptions): Promise<Ok<'registerWebhook'>> {
    return this.#request({ method: 'POST', path: '/api/webhooks/register', auth: 'apiKey', json: body }, options);
  }

  /** Remove a webhook. */
  async deleteWebhook(id: string | number, options?: RequestOptions): Promise<Ok<'deleteWebhook'>> {
    return this.#request({ method: 'DELETE', path: `/api/webhooks/${encodeURIComponent(String(id))}`, auth: 'apiKey' }, options);
  }

  // ---------------------------------------------------------------------
  // Batch jobs
  // ---------------------------------------------------------------------

  /** Upload a CSV of addresses and start a batch job. */
  async uploadBatch(file: Blob | File | Uint8Array, options?: RequestOptions & { filename?: string }): Promise<Ok<'uploadBatch'>> {
    const form = new FormData();
    const isFile = typeof File !== 'undefined' && file instanceof File;
    const name = options?.filename ?? (isFile ? (file as File).name : 'emails.csv');
    const blob = file instanceof Blob ? file : new Blob([new Uint8Array(file)], { type: 'text/csv' });
    form.append('file', blob, name);
    return this.#request({ method: 'POST', path: '/api/batch/upload', auth: 'apiKey', form }, options);
  }

  /** Check a batch job. */
  async getBatchStatus(jobId: string, options?: RequestOptions): Promise<Ok<'getBatchStatus'>> {
    return this.#request({ method: 'GET', path: `/api/batch/status/${encodeURIComponent(jobId)}`, auth: 'apiKey' }, options);
  }

  /** List this key's batch jobs. */
  async getBatchHistory(options?: RequestOptions): Promise<Ok<'getBatchHistory'>> {
    return this.#request({ method: 'GET', path: '/api/batch/history', auth: 'apiKey' }, options);
  }

  /** Download the results of a finished batch job as CSV text. */
  async downloadBatchResults(jobId: string, options?: RequestOptions): Promise<string> {
    return this.#request<string>(
      { method: 'GET', path: `/api/batch/download/${encodeURIComponent(jobId)}`, auth: 'apiKey', raw: true },
      options,
    );
  }

  /**
   * Download the rows of an uploaded file that were SKIPPED, as CSV text.
   *
   * A file can hold rows that are not addresses at all - a header row, a
   * blank line, a row whose first line looked like an address but was not.
   * Those rows are never checked, so they are not in the results file; they
   * are in their own file, and this is where a caller gets them, with the
   * line number each one had in the file they uploaded.
   */
  async downloadBatchSkipped(jobId: string, options?: RequestOptions): Promise<string> {
    return this.#request<string>(
      { method: 'GET', path: `/api/batch/skipped/${encodeURIComponent(jobId)}`, auth: 'apiKey', raw: true },
      options,
    );
  }

  /** Cancel a running batch job. */
  async cancelBatch(jobId: string, options?: RequestOptions): Promise<Ok<'cancelBatch'>> {
    return this.#request({ method: 'POST', path: `/api/batch/cancel/${encodeURIComponent(jobId)}`, auth: 'apiKey' }, options);
  }
  /**
   * Delete one finished batch job, with every file it owns.
   *
   * A job that is still running is refused - cancel it first.
   */
  async deleteBatchJob(jobId: string, options?: RequestOptions): Promise<Ok<'deleteBatchJob'>> {
    return this.#request({ method: 'DELETE', path: `/api/batch/jobs/${encodeURIComponent(jobId)}`, auth: 'apiKey' }, options);
  }

  /** Delete every finished batch job of this key. Running jobs are left alone. */
  async deleteBatchJobs(options?: RequestOptions): Promise<Ok<'deleteBatchJobs'>> {
    return this.#request({ method: 'DELETE', path: '/api/batch/jobs', auth: 'apiKey' }, options);
  }

  // ---------------------------------------------------------------------
  // Accounts
  // ---------------------------------------------------------------------

  /** Create an account. */
  async signup(body: Body<'signup'>, options?: RequestOptions): Promise<Ok<'signup'>> {
    return this.#request({ method: 'POST', path: '/auth/signup', auth: 'none', json: body }, options);
  }

  /** Confirm an account with the code from the verification email. */
  async verifyAccount(body: Body<'verifyAccount'>, options?: RequestOptions): Promise<Ok<'verifyAccount'>> {
    return this.#request({ method: 'POST', path: '/auth/verify', auth: 'none', json: body }, options);
  }

  /** Sign in and receive a session token. */
  async login(body: Body<'login'>, options?: RequestOptions): Promise<Ok<'login'>> {
    return this.#request({ method: 'POST', path: '/auth/login', auth: 'none', json: body }, options);
  }

  /** Send the confirmation code again. */
  async resendCode(body: Body<'resendCode'>, options?: RequestOptions): Promise<Ok<'resendCode'>> {
    return this.#request({ method: 'POST', path: '/auth/resend-code', auth: 'none', json: body }, options);
  }

  /** Ask for a password reset link. */
  async forgotPassword(body: Body<'forgotPassword'>, options?: RequestOptions): Promise<Ok<'forgotPassword'>> {
    return this.#request({ method: 'POST', path: '/auth/forgot-password', auth: 'none', json: body }, options);
  }

  /** Set a new password with the code from the reset email. */
  async resetPassword(body: Body<'resetPassword'>, options?: RequestOptions): Promise<Ok<'resetPassword'>> {
    return this.#request({ method: 'POST', path: '/auth/reset-password', auth: 'none', json: body }, options);
  }

  /** The signed-in account. */
  async getMe(options?: RequestOptions): Promise<Ok<'getMe'>> {
    return this.#request({ method: 'GET', path: '/auth/me', auth: 'session' }, options);
  }

  /** The API key of the signed-in account. */
  async getApiKey(options?: RequestOptions): Promise<Ok<'getApiKey'>> {
    return this.#request({ method: 'GET', path: '/auth/api-key', auth: 'session' }, options);
  }

  /** Everything the account holds, as a portable export. */
  async exportAccount(options?: RequestOptions): Promise<Ok<'exportAccount'>> {
    return this.#request({ method: 'GET', path: '/auth/export', auth: 'session' }, options);
  }

  /** Change the email address of the account. A confirmation code is sent. */
  async startProfileUpdate(body: Body<'startProfileUpdate'>, options?: RequestOptions): Promise<Ok<'startProfileUpdate'>> {
    return this.#request({ method: 'PUT', path: '/auth/profile', auth: 'session', json: body }, options);
  }

  /** Confirm the new email address with the code from the confirmation email. */
  async confirmProfileUpdate(body: Body<'confirmProfileUpdate'>, options?: RequestOptions): Promise<Ok<'confirmProfileUpdate'>> {
    return this.#request({ method: 'POST', path: '/auth/profile/confirm', auth: 'session', json: body }, options);
  }

  /** Change the password of the signed-in account. */
  async changePassword(body: Body<'changePassword'>, options?: RequestOptions): Promise<Ok<'changePassword'>> {
    return this.#request({ method: 'POST', path: '/auth/change-password', auth: 'session', json: body }, options);
  }

  /** Send the API key again to the account's address. */
  async resendApiKey(body: Body<'resendApiKey'>, options?: RequestOptions): Promise<Ok<'resendApiKey'>> {
    return this.#request({ method: 'POST', path: '/auth/resend-key', auth: 'session', json: body }, options);
  }

  /** Replace the API key. The old key stops working at once. */
  async rotateApiKey(body: Body<'rotateApiKey'>, options?: RequestOptions): Promise<Ok<'rotateApiKey'>> {
    return this.#request({ method: 'POST', path: '/auth/rotate-key', auth: 'session', json: body }, options);
  }

  /** Delete the account and everything it holds. */
  async deleteAccount(options?: RequestOptions): Promise<Ok<'deleteAccount'>> {
    return this.#request({ method: 'DELETE', path: '/auth/account', auth: 'session' }, options);
  }

  // ---------------------------------------------------------------------
  // Billing
  // ---------------------------------------------------------------------

  /** The subscription of the signed-in account. */
  async getBillingSubscription(options?: RequestOptions): Promise<Ok<'getBillingSubscription'>> {
    return this.#request({ method: 'GET', path: '/api/billing/subscription', auth: 'session' }, options);
  }

  /**
   * A customer-portal session, with the links to manage the subscription.
   *
   * Fails closed: there is no token-free fallback URL, so the links only
   * exist when the billing provider could be reached.
   */
  async getBillingPortal(options?: RequestOptions): Promise<Ok<'getBillingPortal'>> {
    return this.#request({ method: 'GET', path: '/api/billing/portal', auth: 'session' }, options);
  }

  /**
   * The bought credits of the signed-in account, and the price of one pack.
   *
   * A credit pack is a ONE-OFF purchase of extra credits, apart from any
   * plan: it does not renew, it does not change the plan of the account,
   * and it does not cancel. The bought credits are in their own pile, they
   * never expire, and they are spent after the monthly allowance.
   */
  async getBillingTopup(options?: RequestOptions): Promise<Ok<'getBillingTopup'>> {
    return this.#request({ method: 'GET', path: '/api/billing/topup', auth: 'session' }, options);
  }

  /**
   * Start a checkout for the signed-in account.
   *
   * The answer is a checkout page to open, not a payment: the card is
   * typed by a human on that page, so an agent can start the purchase
   * but cannot complete it.
   */
  async createCheckout(body: Body<'createCheckout'>, options?: RequestOptions): Promise<Ok<'createCheckout'>> {
    return this.#request({ method: 'POST', path: '/api/billing/checkout', auth: 'session', json: body }, options);
  }

  /**
   * Read what a checkout code is for, without buying anything.
   *
   * The code is the secret part of a checkout link. The answer says
   * which plan or pack the link is for and what it costs.
   */
  async readCheckoutCode(code: string, options?: RequestOptions): Promise<Ok<'readCheckoutCode'>> {
    return this.#request({ method: 'GET', path: `/api/billing/checkout/${encodeURIComponent(code)}`, auth: 'none' }, options);
  }

  // ---------------------------------------------------------------------
  // Two-factor authentication
  // ---------------------------------------------------------------------

  /**
   * The two-factor state of the signed-in account: whether it is
   * enrolled, whether it is on, and how many recovery codes are left.
   */
  async getMfaState(options?: RequestOptions): Promise<Ok<'mfaState'>> {
    return this.#request({ method: 'GET', path: '/auth/mfa', auth: 'session' }, options);
  }

  /**
   * Begin enrolling: the answer carries the secret to put in an
   * authenticator app and the URI to type into it.
   */
  async setupMfa(body: Body<'mfaSetup'>, options?: RequestOptions): Promise<Ok<'mfaSetup'>> {
    return this.#request({ method: 'POST', path: '/auth/mfa/setup', auth: 'none', json: body }, options);
  }

  /**
   * Turn two-factor on for an account that has enrolled. The answer
   * carries the recovery codes, and they are shown only this once.
   */
  async enableMfa(body: Body<'mfaEnable'>, options?: RequestOptions): Promise<Ok<'mfaEnable'>> {
    return this.#request({ method: 'POST', path: '/auth/mfa/enable', auth: 'none', json: body }, options);
  }

  /**
   * Answer a two-factor challenge: the code from the authenticator app
   * and the challenge the sign-in returned.
   */
  async verifyMfa(body: Body<'mfaVerify'>, options?: RequestOptions): Promise<Ok<'mfaVerify'>> {
    return this.#request({ method: 'POST', path: '/auth/mfa/verify', auth: 'none', json: body }, options);
  }

  /** Turn two-factor off for the signed-in account. */
  async disableMfa(body: Body<'mfaDisable'>, options?: RequestOptions): Promise<Ok<'mfaDisable'>> {
    return this.#request({ method: 'POST', path: '/auth/mfa/disable', auth: 'session', json: body }, options);
  }

  /**
   * Reset two-factor for an account. This is an ADMIN action: the
   * answer is refused unless the session belongs to an admin.
   */
  async resetMfa(body: Body<'mfaReset'>, options?: RequestOptions): Promise<Ok<'mfaReset'>> {
    return this.#request({ method: 'POST', path: '/auth/mfa/reset', auth: 'session', json: body }, options);
  }

  // ---------------------------------------------------------------------
  // Sessions
  // ---------------------------------------------------------------------

  /**
   * End the session: every session of this account is revoked.
   *
   * The route needs no key - a token that is not valid is simply
   * refused, and the answer says so.
   */
  async logout(options?: RequestOptions): Promise<Ok<'logout'>> {
    return this.#request({ method: 'POST', path: '/auth/logout', auth: 'none' }, options);
  }

  // ---------------------------------------------------------------------
  // Batch jobs
  // ---------------------------------------------------------------------

  /**
   * Check a finished batch job again, for free.
   *
   * The answers of the rows the job carried are carried over, so only
   * the rows that were never answered are checked, and they are not
   * charged for.
   */
  async recheckBatchJob(jobId: string, options?: RequestOptions): Promise<Ok<'recheckBatchJob'>> {
    return this.#request({ method: 'POST', path: `/api/batch/recheck/${encodeURIComponent(jobId)}`, auth: 'apiKey' }, options);
  }

  /**
   * Ask for a short-lived ticket that lets a browser download the
   * results of a finished batch job without carrying the API key in a
   * link.
   */
  async createBatchDownloadTicket(
    body: Body<'createBatchDownloadTicket'>,
    options?: RequestOptions,
  ): Promise<Ok<'createBatchDownloadTicket'>> {
    return this.#request({ method: 'POST', path: '/api/batch/ticket', auth: 'apiKey', json: body }, options);
  }
}
