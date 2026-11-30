# Changelog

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
