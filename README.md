# cleanmail-sdk

TypeScript SDK and command line client for the [CleanMail](https://cleanmail.dev) email verification API.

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
console.log(result.reason);       // valid | invalid | risky | unknown | spam_trap
console.log(result.mxRecord);     // the mail exchanger, or null
console.log(result.riskLevel);    // low | medium | high
```

`deliverable` is true when the mailbox accepted a connection during the SMTP check. A local part that looks like a known probe address (`test@`, `spam@`, `bulk@`, ...) is reported as `reason: 'spam_trap'` with a risk score of 100, and the domain facts are still reported.

### Batch verification

```ts
// up to 100 addresses in one request
const quick = await cleanmail.verifyBatch({ emails: ['a@example.com', 'b@example.com'] });

// or a CSV of any size as a background job
const job = await cleanmail.uploadBatch(csvBytes, { filename: 'emails.csv' });
const status = await cleanmail.getBatchStatus(job.jobId!);
if (status.status === 'completed') {
  const csv = await cleanmail.downloadBatchResults(job.jobId!);
}
```

### Webhooks

```ts
await cleanmail.registerWebhook({ url: 'https://your-app.example/cleanmail' });
const { webhooks } = await cleanmail.listWebhooks();
```

### Errors

```ts
import { CleanMailError } from 'cleanmail-sdk';

try {
  await cleanmail.verifyEmail({ email: 'user@example.com' });
} catch (error) {
  if (error instanceof CleanMailError) {
    error.status;   // HTTP status
    error.code;     // DAILY_LIMIT_EXCEEDED | INVALID_KEY | RATE_LIMIT | ...
    error.request;  // "POST /api/verify"
  }
}
```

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

| Plan | Daily quota | Rate limit |
|---|---|---|
| Free | 50 | 4/s, burst 12 |
| Starter | 300 | 8/s, burst 20 |
| Pro | 1,500 | 12/s, burst 40 |
| Business | 5,000 | 80/s, burst 200 |

New accounts start on the Starter plan. Requesting a plan change is a one-liner with the API - see [the docs](https://cleanmail.dev/docs.html).

## How this stays in sync with the API

`openapi.json` in this repository is a snapshot of the live description at `https://cleanmail.dev/openapi.json`. The types in `src/types.ts` are generated from it, and the test suite:

1. calls every client method against a recording `fetch` and compares the calls with the documented operations, in **both directions** - nothing missing, nothing invented;
2. fetches the **live** description and fails if it has drifted from the snapshot;
3. makes a real verification and fails if the API returns a field the spec does not document;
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

## License

MIT
