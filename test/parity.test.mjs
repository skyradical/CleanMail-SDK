/**
 * Parity test: the client and the published OpenAPI description must agree.
 *
 * Every method the client exposes is actually called against a recording
 * fetch, so this test observes what the SDK really does rather than what a
 * hand-written list says it does. The recorded calls are then compared with
 * the operations in the spec snapshot, in both directions:
 *
 *   - every documented operation is called by the client (nothing missing)
 *   - every call the client makes is documented (nothing invented)
 *
 * This test is offline. The live drift check lives in live.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CleanMailClient, SDK_VERSION } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const spec = JSON.parse(readFileSync(join(here, '..', 'openapi.json'), 'utf8'));

const HTTP_METHODS = ['get', 'post', 'patch', 'put', 'delete'];

/**
 * The operations a developer calls. One documented operation is not one:
 * Paddle's webhook is called by Paddle, with a signature the SDK cannot
 * produce, so a method for it would be a method that cannot work.
 */
const NOT_CALLABLE = new Set([
  // Paddle's webhook is called by Paddle, with a signature the SDK cannot
  // produce, so a method for it would be a method that cannot work.
  'POST /api/billing/webhook',
  // GET /mcp opens the server-to-client stream of the Model Context
  // Protocol. This server is stateless and offers no stream: the route
  // always answers 405. A method for it would be a method that cannot work.
  'GET /mcp',
  // GET /auth/github and GET /auth/github/callback are the two halves of a
  // BROWSER sign-in: the first sends the browser to GitHub, the second is
  // where GitHub sends it back with a one-time code. A library cannot follow
  // a browser redirect and collect the session cookie that comes out of it,
  // so a method for them would be a method that cannot work. The question a
  // client CAN ask - is the door open at all - is answered by
  // GET /auth/github/status, which the client calls as githubAuthStatus().
  'GET /auth/github',
  'GET /auth/github/callback',
  // POST /api/csp-report is how a BROWSER reports a broken
  // Content-Security-Policy: the browser sends the report when it finds
  // a directive it could not obey. A library has no policy to break and
  // no violation to report, so a method for it would be a method with
  // nothing to do.
  'POST /api/csp-report',
]);

/** Every operation the spec documents, as `METHOD /path`. */
function specOperations() {
  const out = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of Object.keys(item)) {
      if (!HTTP_METHODS.includes(method)) continue;
      const entry = `${method.toUpperCase()} ${path}`;
      if (NOT_CALLABLE.has(entry)) continue;
      out.push(entry);
    }
  }
  return out.sort();
}

/** Turn a spec path template into a matcher for a concrete request path. */
function pathMatcher(template) {
  const escaped = template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped.replace(/\\\{[a-zA-Z]+\\\}/g, '[^/]+') + '$');
}

test('the client calls every documented operation, and only documented ones', async () => {
  const calls = [];
  const recordingFetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push({ method: (init?.method ?? 'GET').toUpperCase(), path: url.pathname });
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const client = new CleanMailClient({
    apiKey: 'cm_test_key',
    sessionToken: 'test-session-token',
    fetch: recordingFetch,
  });

  await client.verifyEmail({ email: 'a@example.org' });
  await client.quickVerifyEmail({ email: 'a@example.org' });
  await client.verifyBatch({ emails: ['a@example.org'] });
  await client.demoVerifyEmail({ email: 'a@example.org' });
  await client.getUsage();
  await client.getFeatures();
  await client.searchDocs('how much does a batch cost');
  await client.inspectApiKey('cm_test_key');
  await client.health();
  await client.listWebhooks();
  await client.registerWebhook({ url: 'https://example.org/hook' });
  await client.deleteWebhook('hook-1');
  await client.uploadBatch(new Uint8Array([1, 2, 3]), { filename: 'emails.csv' });
  await client.getBatchStatus('job-1');
  await client.getBatchHistory();
  await client.downloadBatchResults('job-1');
  await client.downloadBatchSkipped('job-1');
  await client.cancelBatch('job-1');
  await client.signup({ email: 'a@example.org', password: 'x'.repeat(12) });
  await client.verifyAccount({ email: 'a@example.org', code: '123456' });
  await client.login({ email: 'a@example.org', password: 'x'.repeat(12) });
  await client.resendCode({ email: 'a@example.org' });
  await client.forgotPassword({ email: 'a@example.org' });
  await client.resetPassword({ email: 'a@example.org', code: '123456', password: 'y'.repeat(12) });
  await client.getMe();
  await client.getApiKey();
  await client.exportAccount();
  await client.searchDocsPost({ q: 'how much does a batch cost' });
  await client.supportStatus();
  await client.supportStatusText();
  await client.extractEmails({ text: 'write to a@example.org' });
  await client.demoExtractEmails({ text: 'write to a@example.org' });
  await client.githubAuthStatus();
  await client.startProfileUpdate({ email: 'a@example.org' });
  await client.confirmProfileUpdate({ code: '123456' });
  await client.changePassword({ currentPassword: 'x'.repeat(12), newPassword: 'y'.repeat(12) });
  await client.resendApiKey({});
  await client.rotateApiKey({});
  await client.deleteAccount();
  await client.deleteBatchJob('job-1');
  await client.deleteBatchJobs();
  await client.getBillingSubscription();
  await client.getBillingPortal();
  await client.getBillingTopup();
  await client.createCheckout({ plan: 'starter' });
  await client.readCheckoutCode('code-1');
  await client.getMfaState();
  await client.setupMfa({ setupToken: 'setup-1' });
  await client.enableMfa({ setupToken: 'setup-1', code: '123456' });
  await client.verifyMfa({ challenge: 'challenge-1', code: '123456' });
  await client.disableMfa({ password: 'x'.repeat(12), code: '123456' });
  await client.resetMfa({ userId: 1, password: 'x'.repeat(12) });
  await client.logout();
  await client.recheckBatchJob('job-1');
  await client.createBatchDownloadTicket({ jobId: 'job-1' });
  await client.mcpCall({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18' },
  });

  const documented = specOperations();
  const matchers = documented.map((entry) => {
    const [method, path] = entry.split(' ');
    return { method, path, matcher: pathMatcher(path) };
  });

  // Direction 1: every call the client made is documented.
  const undocumented = calls.filter(
    (call) => !matchers.some((m) => m.method === call.method && m.matcher.test(call.path)),
  );
  assert.deepEqual(
    undocumented.map((c) => `${c.method} ${c.path}`),
    [],
    'the client calls undocumented operations',
  );

  // Direction 2: every documented operation is called by the client.
  const missing = matchers
    .filter((doc) => !calls.some((call) => call.method === doc.method && doc.matcher.test(call.path)))
    .map((doc) => `${doc.method} ${doc.path}`);
  assert.deepEqual(missing, [], 'the client does not call documented operations');

  assert.equal(calls.length, documented.length, 'the client should make exactly one call per documented operation');
});

test('every operation in the spec has an operationId, so the SDK can be typed', () => {
  const missing = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, op] of Object.entries(item)) {
      if (!HTTP_METHODS.includes(method)) continue;
      if (!op.operationId) missing.push(`${method.toUpperCase()} ${path}`);
    }
  }
  assert.deepEqual(missing, [], 'operations without an operationId');
});

test('the SDK refuses an API route without a key instead of sending the request', async () => {
  let called = false;
  const spyFetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };

  const client = new CleanMailClient({ fetch: spyFetch });
  await assert.rejects(() => client.getUsage(), /needs an API key/);
  assert.equal(called, false, 'the request must not be sent without a key');
});

test('the SDK reports a refused key with the status and the code', async () => {
  const erroringFetch = async () =>
    new Response(JSON.stringify({ error: 'Invalid API key or daily limit', code: 'INVALID_KEY' }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    });

  const client = new CleanMailClient({ apiKey: 'cm_bogus', fetch: erroringFetch });
  await assert.rejects(
    () => client.getUsage(),
    (error) => {
      assert.equal(error.status, 403);
      assert.equal(error.code, 'INVALID_KEY');
      assert.equal(error.isAuthError, true);
      assert.equal(error.request, 'GET /api/usage');
      return true;
    },
  );
});

test('the version the SDK reports is the version that was published', () => {
  const pkg = JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8'));
  assert.equal(SDK_VERSION, pkg.version);
});

test('the README names every reason the API can answer with', () => {
  // The README showed the reasons in a comment next to `result.reason`, and
  // that list was written by hand: it left out 'disposable', 'busy' and
  // 'error', which the API really does answer with. The published
  // description carries the list as an enum, so the README is checked
  // against it - otherwise a reader is left guessing what else can come
  // back.
  //
  // The check looks at the line that documents `result.reason` and not the
  // whole file: 'disposable', 'busy' and 'error' all appear elsewhere in
  // the README for other reasons, so a whole-file search would pass even
  // when the list itself is stale.
  const reasons = spec.components.schemas.VerifyResult?.properties?.reason?.enum;
  assert.ok(Array.isArray(reasons), 'the description must publish the reason enum');

  const readme = readFileSync(join(here, '..', 'README.md'), 'utf8');
  const line = readme
    .split('\n')
    .find((l) => l.includes('result.reason') && l.includes('//'));
  assert.ok(line, 'the README must document result.reason');

  const missing = reasons.filter((r) => !line.includes(r));
  assert.deepEqual(missing, [], `the README does not name these reasons: ${missing.join(', ')}`);
});
