/**
 * Live contract test: the published API and this SDK must still agree.
 *
 * These tests talk to the production API. They are the gate that stops a
 * stale SDK from shipping:
 *
 *   1. the live OpenAPI description has not drifted from the snapshot in this
 *      repository
 *   2. a real verification returns exactly the fields the spec documents
 *      (no undocumented fields leaking into the response)
 *   3. every field the API returns also matches the type the spec declares
 *      for it, and stays inside the documented numeric bounds
 *   4. the API still refuses a bad key the way the spec says it does
 *
 * Check 3 exists because checks 1 and 2 were not enough: the API published
 * a risk score of -10 while the spec declared a minimum of 0, and returned
 * an array of objects where the spec declared an array of strings. Both
 * passed a field-name check.
 *
 * Run them with:  npm run test:live
 * Set CLEANMAIL_API_KEY to also exercise the paid path.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CleanMailClient, CleanMailError } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const snapshot = JSON.parse(readFileSync(join(here, '..', 'openapi.json'), 'utf8'));

const BASE_URL = process.env.CLEANMAIL_BASE_URL ?? 'https://cleanmail.dev';
/** A reserved domain - it has no MX, so this never probes a third party's mail server. */
const SAFE_EMAIL = 'contract-test@example.org';
const HTTP_METHODS = ['get', 'post', 'patch', 'put', 'delete'];

function operationsOf(spec) {
  const out = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of Object.keys(item)) {
      if (HTTP_METHODS.includes(method)) out.push(`${method.toUpperCase()} ${path}`);
    }
  }
  return out.sort();
}

function documentedFields() {
  return Object.keys(snapshot.components.schemas.VerifyResult?.properties ?? {});
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function matchesType(specType, value) {
  const types = Array.isArray(specType) ? specType : [specType];
  const actual = typeOf(value);
  return types.some((type) => {
    if (type === 'integer') return actual === 'number' && Number.isInteger(value);
    if (type === 'number') return actual === 'number';
    return type === actual;
  });
}

/**
 * Every field the API returned must also match the type and the bounds the
 * published description declares for it. A field the description does not
 * describe is not checked here - that is the job of the field-name check.
 */
function assertMatchesSpec(result) {
  const properties = snapshot.components.schemas.VerifyResult?.properties ?? {};
  const problems = [];
  for (const [key, schema] of Object.entries(properties)) {
    if (!(key in result)) continue;
    const value = result[key];
    if (!matchesType(schema.type, value)) {
      problems.push(`${key}: documented ${JSON.stringify(schema.type)}, got ${typeOf(value)}`);
      continue;
    }
    if (typeof value === 'number') {
      if (typeof schema.minimum === 'number' && value < schema.minimum) {
        problems.push(`${key}: ${value} is below the documented minimum ${schema.minimum}`);
      }
      if (typeof schema.maximum === 'number' && value > schema.maximum) {
        problems.push(`${key}: ${value} is above the documented maximum ${schema.maximum}`);
      }
    }
    // An enum is a promise, so it is checked like one. The published
    // description now declares `reason` as an enum of the reasons the
    // service really answers with, and a value outside it is a documented
    // contract the API broke - which a type check alone cannot see, because
    // every value of a string field has the same type.
    if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
      problems.push(`${key}: ${JSON.stringify(value)} is not one of the published ${JSON.stringify(schema.enum)}`);
    }
  }
  assert.deepEqual(problems, [], `the API broke its own contract: ${problems.join('; ')}`);
}

/**
 * A dropped connection is not a broken contract.
 *
 * This file talks to production over a phone's mobile connection, which
 * fails now and then for reasons that have nothing to do with the API
 * keeping its promises. So a TRANSPORT failure is retried. A wrong answer
 * is never retried: that is the thing this file exists to catch, and
 * retrying it would only make the failure arrive later.
 */
async function withRetry(fn, attempts = 3) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      last = error;
      const transport =
        (error instanceof CleanMailError && (error.code === 'ENETWORK' || error.code === 'ETIMEDOUT')) ||
        (!(error instanceof CleanMailError) && error?.name === 'TypeError');
      if (!transport) throw error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      }
    }
  }
  throw last;
}

test('the live OpenAPI description has not drifted from the snapshot', async (t) => {
  let live;
  try {
    const response = await withRetry(() => fetch(`${BASE_URL}/openapi.json`));
    if (!response.ok) {
      t.skip(`the live spec is not reachable right now (HTTP ${response.status})`);
      return;
    }
    live = await response.json();
  } catch (error) {
    t.skip(`the live spec could not be fetched: ${error.message}`);
    return;
  }

  const liveOps = operationsOf(live);
  const snapshotOps = operationsOf(snapshot);
  assert.deepEqual(
    liveOps.filter((op) => !snapshotOps.includes(op)),
    [],
    'the live API has operations this SDK does not know about - regenerate the types and the snapshot',
  );
  assert.deepEqual(
    snapshotOps.filter((op) => !liveOps.includes(op)),
    [],
    'this SDK documents operations the live API no longer has',
  );
});

test('a live verification returns only documented fields', async (t) => {
  const client = new CleanMailClient({ baseUrl: BASE_URL });
  let result;
  try {
    result = await withRetry(() => client.demoVerifyEmail({ email: SAFE_EMAIL }));
  } catch (error) {
    if (error instanceof CleanMailError && error.status === 429) {
      t.skip('the demo endpoint is rate limited right now');
      return;
    }
    throw error;
  }

  const undocumented = Object.keys(result).filter((key) => !documentedFields().includes(key));
  assert.deepEqual(undocumented, [], `the API returned undocumented fields: ${undocumented.join(', ')}`);

  for (const required of ['success', 'email', 'deliverable', 'reason', 'riskLevel']) {
    assert.ok(required in result, `the response is missing the required field "${required}"`);
  }
  assert.equal(result.email, SAFE_EMAIL);
  assert.equal(typeof result.deliverable, 'boolean');
  assert.ok(
    ['valid', 'invalid', 'risky', 'unknown', 'spam_trap'].includes(String(result.reason)),
    `unexpected reason "${String(result.reason)}"`,
  );
  assertMatchesSpec(result);
});

test('a bad API key is refused with 403', async (t) => {
  const client = new CleanMailClient({ apiKey: 'cm_definitely_not_a_real_key', baseUrl: BASE_URL });
  let failure;
  try {
    await withRetry(() => client.getUsage());
  } catch (error) {
    failure = error;
  }
  if (failure && failure.code === 'ENETWORK') {
    t.skip('the API could not be reached to check the refusal');
    return;
  }
  await assert.rejects(
    () => Promise.reject(failure),
    (error) => {
      assert.ok(error instanceof CleanMailError);
      assert.equal(error.status, 403);
      assert.equal(error.isAuthError, true);
      return true;
    },
  );
});

test('the paid path returns the documented verification result', async (t) => {
  const apiKey = process.env.CLEANMAIL_API_KEY;
  if (!apiKey) {
    t.skip('CLEANMAIL_API_KEY is not set - the paid path was not exercised');
    return;
  }
  const client = new CleanMailClient({ apiKey, baseUrl: BASE_URL });
  const result = await withRetry(() => client.verifyEmail({ email: SAFE_EMAIL }));
  const undocumented = Object.keys(result).filter((key) => !documentedFields().includes(key));
  assert.deepEqual(undocumented, [], `the API returned undocumented fields: ${undocumented.join(', ')}`);
  assert.equal(result.email, SAFE_EMAIL);
  assert.ok(['low', 'medium', 'high'].includes(String(result.riskLevel)));
  assertMatchesSpec(result);
});

test('the health and features routes answer', async () => {
  const client = new CleanMailClient({ baseUrl: BASE_URL });
  const health = await withRetry(() => client.health());
  assert.ok(health.status);
  const features = await withRetry(() => client.getFeatures());
  assert.ok(Array.isArray(features.features));
});
