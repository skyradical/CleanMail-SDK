# Changelog

## 0.1.3 - 2026-12-01

- The published description said the batch endpoint accepted "up to 100
  addresses in one request" and declared `maxItems: 100`. The real inline
  limit is **500** (a CSV upload takes 5,000 rows), so a developer reading
  the types would send 500 addresses and get a `400 BATCH_TOO_LARGE`. The
  generator was the source of truth and was wrong; it is fixed, the
  description was regenerated, and the types now say 500.
- The README now says what the API does, carries the disposable-domain and
  free-provider counts, and states that catch-all detection is plan-gated
  (Pro and Business on `/api/verify`, always on batch) instead of leaving a
  reader to assume it runs on every plan.
- The README notes that webhook registrations are held per API worker and are
  lost on restart. The webhooks fire, but the registration does not survive a
  restart or reach the other workers.

## 0.1.2 - 2026-11-30

- The version the SDK reports is now generated from `package.json` at build
  time, and a test asserts the two agree. `0.1.1` shipped with the constant
  still reading `0.1.0`, so `cleanmail --version` reported the wrong
  version - the same class of defect as the published description and the
  API disagreeing, which is what the live contract test exists to catch.
- The publish workflow no longer uses a step condition. The `secrets`
  context is not usable there, which made GitHub reject the workflow file
  outright - the publish job had never run once.

## 0.1.1 - 2026-11-30

- The OpenAPI snapshot and the generated types are refreshed. `mxRecords` is
  an array of `{ priority, exchange }` objects and `responseCode` is a
  number, which is what the API has always returned.
- The live contract test now checks that every field the API returns also
  matches the type and the numeric bounds the published description declares
  for it. A field-name check alone did not catch a risk score of `-10`
  against a documented minimum of `0`.
- The CLI still renders a mail exchanger of `"0"` as "none found", so it
  behaves the same against an older deployment.

## 0.1.0 - 2026-11-30

First release.

- TypeScript SDK covering every operation in the CleanMail OpenAPI 3.1 description (verification, batch jobs, webhooks, usage and accounts).
- `cleanmail` command line client with no runtime dependencies.
- Types generated from the published OpenAPI description.
- Contract tests that compare the client with the live API in both directions.
