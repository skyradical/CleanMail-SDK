# cleanmail-sdk

TypeScript SDK and command line client for the [CleanMail](https://cleanmail.dev) email verification API.

[![npm version](https://img.shields.io/npm/v/cleanmail-sdk)](https://www.npmjs.com/package/cleanmail-sdk)
[![license](https://img.shields.io/npm/l/cleanmail-sdk)](https://github.com/skyradical/CleanMail-SDK/blob/main/LICENSE)
[![CI](https://github.com/skyradical/CleanMail-SDK/actions/workflows/ci.yml/badge.svg)](https://github.com/skyradical/CleanMail-SDK/actions/workflows/ci.yml)
[![Tested daily by ConnectorRank](https://get-agent-router.com/b/io.github.skyradical/cleanmail.svg)](https://get-agent-router.com/c/io.github.skyradical/cleanmail)

**CleanMail** answers one question: is this address deliverable? It looks up the domain's
mail exchangers and opens an SMTP connection to read the reply code.

**It never sends an email to the mailbox.** It connects and listens.

- MX lookup + SMTP handshake - no mail is delivered
- Detects **77** disposable domains, **49** role prefixes, **50** free providers and **8** known spam traps
- Risk score from 0 to 100
- **Free plan: 1,500 verifications a month** (100 a day, no rollover), no credit card. New accounts start on the free plan. Starter is $9 a month (9,000 a month). The allowance is a credit balance: it is granted once every 30 days, the paid plans roll what is left over (up to two months' worth), and only an answer that came costs a credit. **The key is emailed to the confirmed address**: the signup response carries a verification code, not a key, so a key is never mailed to an inbox that has not proved it owns the account.
- A free browser validator, no signup: **[cleanmail.dev/email-validator.html](https://cleanmail.dev/email-validator.html)**

## Why this SDK

- **Zero runtime dependencies** - it uses the platform `fetch`.
- **Typed from the published OpenAPI 3.1 description** - every method's request and response type comes from `openapi.json`, not from hand-written guesses.
- **Contract tested against production** - the test suite checks the live API against this SDK in both directions, so a stale SDK cannot ship.

## Install

Straight from the repository - npm builds the package for you, so this works
without any extra steps:

```bash
npm install skyradical/CleanMail-SDK
```

Or from the npm registry:

```bash
npm install cleanmail-sdk
```

Or clone it:

```bash
git clone https://github.com/skyradical/CleanMail-SDK.git
cd cleanmail-sdk && npm install && npm run build
```

## Quickstart

```ts
import { CleanMailClient } from 'cleanmail-sdk';

const cleanmail = new CleanMailClient({ apiKey: process.env.CLEANMAIL_API_KEY! });

const result = await cleanmail.verifyEmail({ email: 'user@example.com' });

console.log(result.deliverable);  // true | false
console.log(result.reason);       // valid | risky | accepted | mailbox_full | invalid | disposable | spam_trap | blocked | busy | unknown | error
console.log(result.mxRecord);     // the mail exchanger, or null
console.log(result.riskLevel);    // low | medium | high
console.log(result.answer);       // one honest sentence, safe to quote
```

### The sentence you can quote

Every answer carries an `answer` field: one sentence about that address,
written so it can be quoted word for word without claiming more than the
check established.

```ts
console.log(result.answer);
// 'user@example.com exists: the mail server confirmed the mailbox and took the message.'
```

It is not a translation of the fields - it is the sentence a person
should hear. An `accepted` answer says the server took the recipient
without saying whether the mailbox is there, a `busy` answer says the
server asked us to come back later and that nothing was charged, and a
catch-all domain is never reported as a mailbox that exists. The full
contract - every reason, every field and the rules an assistant must
follow - is published at
`https://cleanmail.dev/.well-known/assistant-contract.json`.

`deliverable` is true when the mail server accepted the recipient during the SMTP check. Some mail servers accept every recipient without confirming that the mailbox exists - Yahoo, AOL and (sometimes) Microsoft do this on purpose, so a stranger cannot learn which of their mailboxes are real. For those, the answer is `reason: 'accepted'` with `existenceConfirmed: false`: the provider took the recipient, and the mailbox was never confirmed. A local part that looks like a known probe address (`test@`, `spam@`, `bulk@`, ...) is reported as `reason: 'spam_trap'` with a risk score of 100, and the domain facts are still reported.

### What the reasons mean

`reason` is the verdict, and every value has one meaning:

| reason | what it means | `deliverable` | charged |
|---|---|---|---|
| `valid` | the mail server confirmed the mailbox and took the message for it | true | yes |
| `risky` | the mailbox exists, but the signals around it are poor | true | yes |
| `accepted` | the server took the recipient but would not say whether the mailbox exists - a catch-all domain, or a provider that takes every address on purpose | true | yes |
| `mailbox_full` | the mailbox EXISTS but cannot take mail right now (552, or a 5.2.x refusal) | false | yes |
| `invalid` | the mail server said this mailbox does not exist | false | yes |
| `disposable` | the domain is a known throwaway provider | false | yes |
| `spam_trap` | the address looks like a probe, and the mail server did not confirm a mailbox | false | yes |
| `busy` | the server said to come back later - nobody answered about the mailbox | false | no |
| `unknown` | nobody answered about the mailbox | false | no |
| `blocked` | an administrator blocked this address, this domain or this network | false | no |
| `error` | the check did not happen | false | no |

A check that did not answer is not charged, so `busy` and `unknown` cost
nothing. `existenceConfirmed` says whether the answer settles that the
mailbox exists - it is true for `mailbox_full`, which is the one people
read wrongly most often: the mailbox is real, the server just would not
take the mail.

`isRoleAccount` - the address is `info@`, `support@`, `admin@` and the
like - is published on every plan and on every endpoint. It is a fact
about the address, not a premium feature.

### Finding addresses, and asking the service how it is

Two more things the API does, and they are deliberately different from a check.

```ts
// FIND the addresses in a block of text. This never talks to a mail
// server, so it costs nothing from the allowance and it says nothing
// about whether the addresses work.
const found = await cleanmail.extractEmails({ text: 'write to a@example.org' });

// The same thing without a key, on the free lane.
const free = await cleanmail.demoExtractEmails({ text: 'write to a@example.org' });

// How the service is doing. 'ok', 'degraded' or 'down', with whatever is
// open. It carries no customer data.
const health = await cleanmail.supportStatus();

// The same answer as plain text, one line per open alert.
const lines = await cleanmail.supportStatusText();
```

`extractEmails` and `demoExtractEmails` **find** addresses; they do not **check**
them. Use `verifyEmail` for that. The free lane is limited per network address,
so a client that leans on it should read the refusal.

### Batch verification

```ts
// up to 500 addresses in one request
const quick = await cleanmail.verifyBatch({ emails: ['a@example.com', 'b@example.com'] });

// or a CSV of up to 100,000 rows as a background job
const job = await cleanmail.uploadBatch(csvBytes, { filename: 'emails.csv' });
const status = await cleanmail.getBatchStatus(job.jobId!);
if (status.status === 'completed') {
  const csv = await cleanmail.downloadBatchResults(job.jobId!);
}
```

A file can hold rows that are not addresses. Those are skipped, and they are
in their own file, with the line number each one had in the file you uploaded:

```ts
const skipped = await cleanmail.downloadBatchSkipped(job.jobId!);
```

### Catch-all detection

Catch-all probing runs on **every plan**: `POST /api/verify` returns `isCatchall` for Free
accounts exactly as it does for paid ones, and it always runs on batch verification. It does
not run on `/api/verify/quick` or on the free demo endpoint (`/api/demo/verify`), so those two
answers never carry the field.

Greylist detection is different: it is paid-plan only and starts at **Pro**.

### Webhooks

```ts
await cleanmail.registerWebhook({ url: 'https://your-app.example/cleanmail' });
const { webhooks } = await cleanmail.listWebhooks();
```

> Registrations are stored in CleanMail's database, not in a worker process. Every worker
> reads the same registry, so a `webhookId` you register works on any of them, and the
> registration is still there after a restart. Check the delivery logs if a callback does
> not arrive.

### Errors

```ts
import { CleanMailError } from 'cleanmail-sdk';

try {
  await cleanmail.verifyEmail({ email: 'user@example.com' });
} catch (error) {
  if (error instanceof CleanMailError) {
    error.status;   // HTTP status
    error.code;     // CREDITS_EXHAUSTED | INVALID_KEY | RATE_LIMIT | ...
    error.request;  // "POST /api/verify"
  }
}
```

### When the answer is 'busy'

A mail server can ask us to come back later: `421`, `450`, `451` and `452`
mean the server was busy, not that the mailbox is bad. The answer then says
`reason: 'busy'`, and the server tells you how long to wait.

```json
{
  "reason": "busy",
  "responseCode": 451,
  "retryAfterSeconds": 30,
  "details": "The mail server asked us to come back later."
}
```

A `busy` answer is not charged - you only pay for answers. The check is
retried once by the service; if the server is still busy, ask again after
`retryAfterSeconds`.

The response headers say the same thing in numbers:

| Header | What it means |
| --- | --- |
| `X-RateLimit-Limit` | the monthly credit grant of the plan |
| `X-RateLimit-Remaining` | how many credits are left on the balance |
| `X-Cost` | `1` for an answer, `0` when the server did not answer |
| `Retry-After` | seconds to wait, on a `busy` answer and on a `429` |

### Accounts, keys and billing

```ts
await cleanmail.getApiKey();              // the key of the signed-in account
await cleanmail.exportAccount();          // everything the account holds
await cleanmail.rotateApiKey({});         // replace the key; the old one stops
await cleanmail.resendApiKey({});         // send the key to the account's address
await cleanmail.startProfileUpdate({ email: 'new@example.com' });
await cleanmail.confirmProfileUpdate({ code: '123456' });
await cleanmail.changePassword({ currentPassword: '...', newPassword: '...' });
await cleanmail.getBillingSubscription();
await cleanmail.getBillingPortal();       // the links to manage the subscription
await cleanmail.deleteAccount();

// A purchase is started, not finished: the answer is a checkout page to
// open, and the card is typed by a human on that page.
const checkout = await cleanmail.createCheckout({ plan: 'starter' });
await cleanmail.readCheckoutCode(checkout.url!.split('/').pop()!);
```

### Two-factor authentication

```ts
await cleanmail.getMfaState();                  // enrolled? on? how many recovery codes left?
const setup = await cleanmail.setupMfa({ setupToken: '...' });
await cleanmail.enableMfa({ setupToken: '...', code: '123456' });  // the recovery codes come once
await cleanmail.verifyMfa({ challenge: '...', code: '123456' });
await cleanmail.disableMfa({ password: '...', code: '123456' });
await cleanmail.resetMfa({ userId: 7, password: '...' });          // an ADMIN action
await cleanmail.logout();                        // every session of the account ends
```

### Batch jobs

```ts
const job = await cleanmail.uploadBatch(csvBytes, { filename: 'emails.csv' });
await cleanmail.getBatchStatus(job.jobId);
await cleanmail.getBatchHistory();
await cleanmail.downloadBatchResults(job.jobId);
await cleanmail.cancelBatch(job.jobId);
await cleanmail.deleteBatchJob(job.jobId);
await cleanmail.deleteBatchJobs();

// Check a finished job again: the answers it already has are carried
// over, so only the rows that were never answered are checked, and
// they are not charged for.
await cleanmail.recheckBatchJob(job.jobId);

// A short-lived ticket that lets a browser download the results without
// carrying the API key in a link.
await cleanmail.createBatchDownloadTicket({ jobId: job.jobId });
```

A batch that could not finish every address ends as `partial`, with the
number of addresses that were still waiting in `queued` and the reason in
`stop_detail`. The addresses that were checked are real answers and can be
downloaded.

## Command line

```bash
npx cleanmail verify user@example.com
npx cleanmail demo user@example.com        # free, no key, rate limited
npx cleanmail usage
npx cleanmail batch upload emails.csv
npx cleanmail batch status <jobId>
npx cleanmail webhooks add https://your-app.example/cleanmail
```

The API key is read from `--key`, then `CLEANMAIL_API_KEY`, then `~/.cleanmail/config.json` (written with mode `0600`). Run `cleanmail --help` for the full list.

## Plans

| Plan | Credits a month | Rate limit |
|---|---|---|
| Free | 1,500 | 4/s, burst 12 |
| Starter | 9,000 | 8/s, burst 20 |
| Pro | 45,000 | 12/s, burst 40 |
| Business | 150,000 | 80/s, burst 200 |
| Enterprise | 600,000 | — |

Rate limits are the aggregate across the four API workers. New accounts start on the
**Free** plan - 1,500 credits a month, plus 100 a day from that allowance - and
Starter is a paid plan at $9 a month. Requesting a plan change is a
one-liner with the API - see [the docs](https://cleanmail.dev/docs.html).

## How this stays in sync with the API

`openapi.json` in this repository is a snapshot of the live description at `https://cleanmail.dev/openapi.json`. The types in `src/types.ts` are generated from it, and the test suite:

1. calls every client method against a recording `fetch` and compares the calls with the documented operations, in **both directions** - nothing missing, nothing invented;
2. fetches the **live** description and fails if it has drifted from the snapshot;
3. makes a real verification and fails if the API returns a field the spec does not document, or a value outside the range the spec documents;
4. checks that a bad key is still refused with `403`.

```bash
npm test          # offline parity checks
npm run test:live # talks to production
```

## Links

- API home: https://cleanmail.dev
- Documentation: https://cleanmail.dev/docs.html
- Free email validator: https://cleanmail.dev/email-validator.html
- OpenAPI description: https://cleanmail.dev/openapi.json
- Postman collection: https://cleanmail.dev/postman_collection.json

## Directory listing

This server is listed and checked daily by [ConnectorRank](https://get-agent-router.com/c/io.github.skyradical/cleanmail).

```
connectorrank-verify=2VMHABCIY6FFCGEF2COXEP7K
```

## License

MIT
