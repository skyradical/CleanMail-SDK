# Changelog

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
