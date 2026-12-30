# Changelog

## 0.1.17 - 2026-12-30

- **Every answer now carries a sentence that is safe to quote.** The
  fields were always right, but they were right in a way that is easy to
  misread: `deliverable: true` beside `reason: 'accepted'` says the
  server TOOK the recipient, which is not the same as saying the mailbox
  exists. The new `answer` field is one sentence about that address,
  written so it can be quoted word for word without claiming more than
  the check established. A catch-all domain is never reported as a
  mailbox that exists, a refusal says nothing was charged, and a
  greylisted server says to come back later.

- **The contract is machine-readable.** Every reason, every field and
  the rules an assistant must follow are published at
  `https://cleanmail.dev/.well-known/assistant-contract.json`, and the
  OpenAPI description carries the same contract.

- **No existing method changed.** `answer` is a new field on the
  existing responses.

## 0.1.16 - 2026-12-27

- **A full mailbox is its own verdict.** A 552 - and a 5.2.x refusal
  under any other code - used to be published as `accepted`, which says
  the mail server TOOK the message, while the detail said the mailbox was
  full. It is `mailbox_full` now: the mailbox exists
  (`existenceConfirmed` is true), it cannot take mail right now
  (`deliverable` is false), and the check is still an answer, so it is
  still charged. The `reason` type carries the new value.

- **Every reason now has one published meaning.** The OpenAPI snapshot
  is refreshed from the live service, and the description of `reason` is
  generated from the same vocabulary the service uses - so the meanings
  in the documentation are the meanings in the code, and the README
  carries the same table.

- **`isRoleAccount` is on every plan.** It was hidden below Starter on
  the full check and on the batch and published on the quick check and
  on the demo, so the same field meant two different things depending on
  the door the customer came through. It is a fact about the address, so
  every plan and every endpoint publishes it.

- **No existing method changed.**

## 0.1.15 - 2026-12-27

- **The OpenAPI snapshot is the live one again.** The copy in this
  repository was months old in places: it still said the free plan allows
  fifty checks a day (it allows 100), it still described the MCP endpoint
  as offering two tools (it offers seven), and it was missing the
  endpoints and the fields the service has since added. It is refreshed
  from `https://cleanmail.dev/openapi.json` and committed, so the types
  are generated from what the service actually does.

- **The README's numbers were corrected.** 77 disposable domains, not 76.
  A CSV upload takes 100,000 rows, not 5,000. The free plan allows 100
  checks a day, not 50.

- **The MCP server offers seven tools.** `verify_email`, `check_domain`,
  `get_usage`, `verify_emails`, `get_batch_status`, `download_batch_results`
  and `extract_emails`. The catalogue lives on the service
  (`mcp-tools.json`); this package only carries the REST client and the
  specification.

- **Eleven methods were added.** The refreshed snapshot documents
  twelve routes the client did not call; eleven of them are now
  methods: `createCheckout`, `readCheckoutCode`, `getMfaState`,
  `setupMfa`, `enableMfa`, `verifyMfa`, `disableMfa`, `resetMfa`,
  `logout`, `recheckBatchJob` and `createBatchDownloadTicket`. The
  twelfth is `POST /api/csp-report`, which is how a BROWSER reports a
  broken Content-Security-Policy - a library has no violation to
  report, so it stays out with a written reason.

- **No existing method changed.**

## 0.1.14 - 2026-12-17

- **The README now says what the service does.**
  - Catch-all probing is not plan-gated: `POST /api/verify` returns
    `isCatchall` on every plan, Free included, and it always runs on
    batch verification. The README claimed it was Pro and Business only.
    Greylist detection IS paid-only, from Pro up - that part was right.
  - Webhook registrations are stored in the service's database, shared by
    every worker, and survive a restart. The README claimed they were held
    per API worker and were lost on restart. They are not.
  - No method changed.

## 0.1.13 - 2026-12-16

- **The agent string now carries the real version.** The client sent
  `cleanmail-sdk/0.1.0` while the package was 0.1.12 - a version typed
  into the source next to the one that is generated. It is now read from
  the generated version file, so the service sees the version of the
  package it is actually running. No method changed.

## 0.1.12 - 2026-12-16

- **The published file size is the size the service accepts.** The
  snapshot carried "a file may be up to 0MB" - the description generator
  read the byte count, stopped at the first number of `10 * 1024 * 1024`
  and divided it. The API now states the limit in megabytes and derives
  the bytes from it, and the snapshot and the types are regenerated from
  the live description, so they say 10MB. No method changed.

## 0.1.11 - 2026-12-15

- **The SDK catches up with the published API.** The live description had
  grown nine operations the client did not know about, and the test that
  checks the two against each other has been failing since 2026-12-12.
  The snapshot and the types are regenerated from the live description,
  and the client grows the methods for the seven that a library can
  actually call: `extractEmails`, `demoExtractEmails`, `searchDocsPost`,
  `supportStatus`, `supportStatusText`, `githubAuthStatus` and
  `getBillingTopup`.
- **The two browser redirects are recorded, not faked.** `GET /auth/github`
  and `GET /auth/github/callback` are the halves of a browser sign-in: a
  library cannot follow the redirect and collect the session cookie that
  comes out of it, so they are listed in the test's `NOT_CALLABLE` set with
  the reason, instead of becoming methods that could never work. The
  question a client can ask - is the door open at all - is answered by
  `githubAuthStatus()`.
- **The plan table in the README was out of date.** New accounts start on
  the **Free** plan, and Starter is a paid plan at $9 a month; the README
  still said Starter was free.

## 0.1.10 - 2026-12-12

- The published wording is finished: the refusal says that the credit
  allowance of the plan is used up, and the machine-readable text no
  longer speaks of a daily quota. The snapshot and the types are
  regenerated from the live specification.

## 0.1.9 - 2026-12-12

- **The allowance is a monthly credit balance, not a daily quota.** Every
  plan now grants its credits once per 30-day period - Free 1,500, Starter
  9,000, Pro 45,000, Business 150,000, Enterprise 600,000 - what is left
  rolls over (up to two months' worth), and there is no daily cap. The
  published numbers are the old daily allowance times thirty, so no plan
  became stingier.
- **Only an answer that came costs a credit.** A check answered from the
  verdict cache is free, and so is a check the mail server never answered;
  both give the credit back.
- **The published types carry the current wording.** The snapshot and the
  types are regenerated from the live specification, so `creditsUsed`,
  `creditsBalance` and `monthlyCredits` are in the shipped `.d.ts`, and the
  refusal code is `CREDITS_EXHAUSTED`.

## 0.1.8 - 2026-12-07

- **The service no longer publishes a catch-all answer it did not earn.** The
  result used to start life as `isCatchall: false`, so a domain we had never
  probed was published as "not catch-all" - a guess dressed as a fact - and
  the +40 catch-all risk penalty was skipped with it. An untested domain is
  now *absent* from the answer and NULL in the capture table.
- **The catch-all probe now runs on every plan** on `/api/verify`, and always
  on the batch endpoints. It is a property of the domain and is cached per
  domain, so it costs one extra conversation per domain, not one per check.
  `/api/verify/quick` and the demo endpoint still never probe.
- **The published types carry the current wording.** The snapshot and the
  types are regenerated from the live specification, so the catch-all
  description, and the note that the MCP catalogue is open (`initialize` and
  `tools/list` answer without a key; a call still needs one), are correct in
  the shipped `.d.ts`.


## 0.1.7 - 2026-12-07

- **The registry description now points at the MCP setup page.** The MCP
  Registry caps a description at 100 characters, so the words were trimmed to
  make room for `https://cleanmail.dev/mcp.html` - the page that says how to
  connect, what the two tools do, and what a check costs.
- **The publish workflow now says whether it published anything.** A green
  run used to be possible when the registry refused a duplicate version; it
  now fails loudly and says that a new version is needed.
- **`searchDocs(query)` - ask the documentation a question from the SDK.**
  The live API answers `GET /.well-known/search` (the Search for Agents
  endpoint, published on 2026-12-07) and the SDK had not heard of it, so the
  contract test failed with *"the live API has operations this SDK does not
  know about"*. The snapshot and the types are regenerated, and the client
  can now ask the documentation a question: `format: 'json'` (the default)
  gives the passages as data, `format: 'markdown'` gives them as Markdown.
  It needs no API key and spends no allowance.

## 0.1.6 - 2026-12-06

- **The README no longer says the key comes back with the signup response.**
  It does not: the signup response carries a verification code, and the key
  is emailed to the address once it has been confirmed - so a key is never
  mailed to an inbox that has not proved it owns the account.
- **`reason` is now a ten-value set.** The API answers `blocked` when an
  admin has blocked the client address or the mail domain, and the README
  (which is checked against the published description) now names it.
- **`downloadBatchSkipped(jobId)`** - the rows of an uploaded file that were
  not addresses and were therefore never checked, as CSV, with the line
  number each one had in the file you uploaded. The parity test proved the
  method was missing: the API documents the route and the SDK did not call
  it.
- The OpenAPI snapshot and the generated types are refreshed from the live
  description, so the contract test is green again.

## 0.1.5 - 2026-12-04

- **The API no longer claims a mailbox exists when the mail server never
  said so.** Yahoo, AOL and (sometimes) Microsoft answer `250 recipient ok`
  for every recipient, on purpose - a provider that tells a stranger which
  of its mailboxes are real hands out an address list. For those, the API
  now answers `reason: 'accepted'` with a new `existenceConfirmed: false`
  field: the provider took the recipient, and the mailbox was never
  confirmed. `deliverable` is still `true` (the server really did accept the
  recipient), the risk score rises, and nothing about billing or latency
  changes. Gmail is not affected - it answers `550` for a mailbox that
  cannot exist, which is a fact.
- `reason` is now a **nine-value** set: `"accepted" | "busy" | "disposable" |
  "error" | "invalid" | "risky" | "spam_trap" | "unknown" | "valid"`.
- Two new fields on every verification result: `existenceConfirmed` (did the
  answer settle whether the mailbox exists?) and `exchanger` (the mail server
  that answered).
- The SDK can now speak the **Model Context Protocol**: `mcpCall()` posts a
  JSON-RPC 2.0 message to `/mcp` - `initialize`, `tools/list`, `tools/call`.
  The tools are `verify_email` and `check_domain`, and a verification
  through them is the same check as `verifyEmail`, with the same rate limit
  and the same accounting.
- The SDK's OpenAPI snapshot is refreshed from the live description.

## 0.1.4 - 2026-12-04

- **`reason` is now a closed set of eight values, not a free string.** The
  published description carried the reasons as *examples*, and the examples
  were wrong in both directions: they left out `disposable` and `error`,
  which the API really does answer with, and an example is not a promise.
  The description now declares an enum, and the types generated from it are
  `reason: "busy" | "disposable" | "error" | "invalid" | "risky" | "spam_trap" | "unknown" | "valid"`.
  **This is a breaking change for TypeScript callers** who assigned a
  `string` to a `reason` field - widen it (`string`) or narrow it with the
  exported union.
- The SDK's OpenAPI snapshot is refreshed from the live description, and the
  live contract test now checks that a returned `reason` is one of the
  published values. A type check alone cannot catch this: every value of a
  string field has the same type.
- The README listed the reasons by hand, with the same three omissions. It
  is now checked against the published description, so it cannot drift again.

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
