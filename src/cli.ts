#!/usr/bin/env node
/**
 * cleanmail - command line access to the CleanMail email verification API.
 *
 * The API key is resolved in this order: `--key`, then the CLEANMAIL_API_KEY
 * environment variable, then `~/.cleanmail/config.json` (written with mode
 * 0600). Nothing is ever printed that would leak the key itself.
 */
import { parseArgs } from 'node:util';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CleanMailClient, CleanMailError, SDK_VERSION } from './index.js';

const CONFIG_DIR = join(homedir(), '.cleanmail');
const CONFIG_FILE = join(CONFIG_DIR, 'config.json');

type Config = { apiKey?: string; sessionToken?: string; baseUrl?: string };

function loadConfig(): Config {
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) as Config;
  } catch {
    return {};
  }
}

function saveConfig(config: Config): void {
  if (!existsSync(CONFIG_DIR)) mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
}

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: string, text: string) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const green = (t: string) => paint('32', t);
const red = (t: string) => paint('31', t);
const yellow = (t: string) => paint('33', t);
const dim = (t: string) => paint('2', t);

function out(line = ''): void {
  process.stdout.write(line + '\n');
}

function die(message: string, code = 1): never {
  process.stderr.write(red('error') + ` ${message}\n`);
  process.exit(code);
}

function usage(): string {
  return `cleanmail ${SDK_VERSION} - email verification from the command line

USAGE
  cleanmail <command> [options]

COMMANDS
  verify <email>              Verify one address (needs an API key)
  verify-file <path>          Verify every address in a file, one per line
  demo <email>                Verify one address for free (no key, rate limited)
  usage                       Show usage and limits for the API key
  key [key]                   Check whether an API key is valid
  features                    Show the features this deployment publishes
  health                      Check that the API is up
  batch upload <file.csv>     Upload a CSV of addresses and start a job
  batch status <jobId>        Check a batch job
  batch list                  List this key's batch jobs
  batch download <jobId>      Download a finished job's results (CSV)
  batch cancel <jobId>        Cancel a running job
  webhooks list               List registered webhooks
  webhooks add <url>          Register a webhook
  webhooks remove <id>        Remove a webhook
  account signup <email> <password>
  account login <email> <password>
  account whoami              Show the signed-in account
  account verify <email> <code>
  account resend <email>      Send the confirmation code again
  account forgot <email>      Ask for a password reset link
  account reset <email> <code> <password>
  config set-key <key>        Save an API key in ~/.cleanmail/config.json
  config show                 Show the stored configuration (never the secrets)
  config clear                Remove the stored configuration

OPTIONS
  --key <key>       API key to use
  --base-url <url>  API base URL (default https://cleanmail.dev)
  --json            Print raw JSON instead of a table
  --timeout <ms>    Request timeout (default 30000)
  --no-color        Disable colour
  -h, --help        Show this help
  -v, --version     Show the version

ENVIRONMENT
  CLEANMAIL_API_KEY  used when --key is not given

Docs: https://cleanmail.dev/docs.html
`;
}

function renderVerify(result: Record<string, unknown>): void {
  const deliverable = result.deliverable === true;
  const reason = String(result.reason ?? 'unknown');
  const riskLevel = String(result.riskLevel ?? 'low');
  const headline = deliverable ? green('deliverable') : red('not deliverable');
  const risk = riskLevel === 'high' ? red(riskLevel) : riskLevel === 'medium' ? yellow(riskLevel) : riskLevel;

  out(`${headline}  ${String(result.email ?? '')}`);
  out(`  reason       ${reason}`);
  if (result.details) out(`  details      ${String(result.details)}`);
  // A domain with no mail exchangers is answered with an empty value. The
  // "0" check is kept so the CLI also renders the sentinel an older
  // deployment used to answer with as "none found".
  const mx = result.mxRecord;
  const hasMx = Boolean(mx) && String(mx) !== '0';
  out(`  mail exch.   ${hasMx ? String(mx) : dim('none found')}`);
  if (result.responseCode !== undefined && result.responseCode !== null) {
    out(`  smtp code    ${String(result.responseCode)}`);
  }
  out(`  risk         ${risk} ${dim(`(${String(result.riskScore ?? 0)}/100)`)}`);
  const flags = ['isDisposable', 'isRoleAccount', 'isFreeProvider', 'isSpamTrap', 'isCatchall']
    .filter((f) => result[f] === true)
    .map((f) => f.replace(/^is/, '').toLowerCase());
  if (flags.length) out(`  flags        ${flags.join(', ')}`);
}

function resolveKey(args: Record<string, unknown>, config: Config): string | undefined {
  const fromArgs = args.key as string | undefined;
  const fromEnv = process.env.CLEANMAIL_API_KEY;
  return fromArgs ?? fromEnv ?? config.apiKey;
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      key: { type: 'string' },
      'base-url': { type: 'string' },
      json: { type: 'boolean', default: false },
      timeout: { type: 'string' },
      'no-color': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });

  if (values.version) {
    out(SDK_VERSION);
    return;
  }
  if (values.help || positionals.length === 0) {
    out(usage());
    return;
  }

  const config = loadConfig();
  const apiKey = resolveKey(values, config);
  const baseUrl = (values['base-url'] as string | undefined) ?? config.baseUrl;
  const timeout = values.timeout ? Number(values.timeout) : undefined;

  const client = new CleanMailClient({
    apiKey,
    sessionToken: config.sessionToken,
    baseUrl,
    timeout,
  });

  const [command, ...rest] = positionals;
  const json = values.json === true;

  const needKey = (): string => {
    if (!apiKey) die('This command needs an API key. Use --key, set CLEANMAIL_API_KEY, or run: cleanmail config set-key <key>');
    return apiKey;
  };

  const print = (value: unknown) => out(JSON.stringify(value, null, 2));

  switch (command) {
    case 'verify': {
      const email = rest[0];
      if (!email) die('Usage: cleanmail verify <email>');
      needKey();
      const result = await client.verifyEmail({ email });
      if (json) print(result);
      else renderVerify(result as Record<string, unknown>);
      break;
    }
    case 'verify-file': {
      const file = rest[0];
      if (!file) die('Usage: cleanmail verify-file <path>');
      needKey();
      const lines = readFileSync(file, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
      let deliverable = 0;
      for (const email of lines) {
        const result = await client.verifyEmail({ email });
        if ((result as Record<string, unknown>).deliverable === true) deliverable++;
        if (json) print(result);
        else renderVerify(result as Record<string, unknown>);
      }
      out(dim(`\n${lines.length} checked, ${deliverable} deliverable`));
      break;
    }
    case 'demo': {
      const email = rest[0];
      if (!email) die('Usage: cleanmail demo <email>');
      const result = await client.demoVerifyEmail({ email });
      if (json) print(result);
      else renderVerify(result as Record<string, unknown>);
      break;
    }
    case 'usage': {
      needKey();
      const usage = await client.getUsage();
      if (json) print(usage);
      else {
        const u = usage as Record<string, unknown>;
        out(`plan          ${String(u.plan)}`);
        out(`credits used  ${String(u.creditsUsed)} / ${String(u.monthlyCredits)}`);
        out(`credits left  ${String(u.creditsBalance)}`);
        if (u.renewsAt) out(`renews at     ${String(u.renewsAt)}`);
      }
      break;
    }
    case 'key': {
      const key = rest[0] ?? needKey();
      const info = await client.inspectApiKey(key);
      if (json) print(info);
      else {
        const k = info as Record<string, unknown>;
        out(`valid         ${k.valid === true ? green('yes') : red('no')}`);
        out(`plan          ${String(k.plan)}`);
        out(`credits used  ${String(k.creditsUsed)} / ${String(k.monthlyCredits)}`);
        out(`credits left  ${String(k.creditsBalance)}`);
      }
      break;
    }
    case 'features': {
      const features = await client.getFeatures();
      if (json) print(features);
      else {
        const f = features as Record<string, unknown>;
        out(`version       ${String(f.version)}`);
        for (const item of (f.features as Array<Record<string, unknown>>) ?? []) {
          out(`  ${item.enabled === true ? green('on ') : dim('off')}  ${String(item.name)}`);
        }
      }
      break;
    }
    case 'health': {
      const health = await client.health();
      if (json) print(health);
      else out(`status        ${String((health as Record<string, unknown>).status)}`);
      break;
    }
    case 'batch': {
      const action = rest[0];
      needKey();
      if (action === 'upload') {
        const file = rest[1];
        if (!file) die('Usage: cleanmail batch upload <file.csv>');
        const bytes = readFileSync(file);
        const result = await client.uploadBatch(new Uint8Array(bytes), { filename: file.split('/').pop() });
        if (json) print(result);
        else {
          const r = result as Record<string, unknown>;
          out(`job           ${String(r.jobId)}`);
          if (r.message) out(`message       ${String(r.message)}`);
        }
      } else if (action === 'status') {
        const jobId = rest[1];
        if (!jobId) die('Usage: cleanmail batch status <jobId>');
        const status = await client.getBatchStatus(jobId);
        if (json) print(status);
        else {
          const s = status as Record<string, unknown>;
          out(`job           ${String(s.jobId)}`);
          out(`status        ${String(s.status)}`);
          out(`processed     ${String(s.processed)} / ${String(s.total)}`);
          out(`valid         ${String(s.valid)}   invalid ${String(s.invalid)}   queued ${String(s.queued)}`);
        }
      } else if (action === 'list') {
        const history = await client.getBatchHistory();
        if (json) print(history);
        else {
          const jobs = (history as Record<string, unknown>).jobs as Array<Record<string, unknown>> | undefined;
          if (!jobs?.length) out(dim('no batch jobs yet'));
          for (const job of jobs ?? []) {
            out(`${String(job.jobId ?? job.id)}  ${String(job.status ?? '')}  ${String(job.total ?? '')} addresses`);
          }
        }
      } else if (action === 'download') {
        const jobId = rest[1];
        if (!jobId) die('Usage: cleanmail batch download <jobId>');
        const csv = await client.downloadBatchResults(jobId);
        out(csv);
      } else if (action === 'cancel') {
        const jobId = rest[1];
        if (!jobId) die('Usage: cleanmail batch cancel <jobId>');
        const result = await client.cancelBatch(jobId);
        if (json) print(result);
        else out(String((result as Record<string, unknown>).message ?? 'cancelled'));
      } else {
        die('Usage: cleanmail batch <upload|status|list|download|cancel>');
      }
      break;
    }
    case 'webhooks': {
      const action = rest[0];
      needKey();
      if (action === 'list') {
        const result = await client.listWebhooks();
        if (json) print(result);
        else {
          const hooks = (result as Record<string, unknown>).webhooks as Array<Record<string, unknown>> | undefined;
          if (!hooks?.length) out(dim('no webhooks registered'));
          for (const hook of hooks ?? []) out(`${String(hook.id ?? hook.webhookId)}  ${String(hook.url)}`);
        }
      } else if (action === 'add') {
        const url = rest[1];
        if (!url) die('Usage: cleanmail webhooks add <url>');
        const result = await client.registerWebhook({ url });
        if (json) print(result);
        else out(`registered    ${String((result as Record<string, unknown>).webhookId)}`);
      } else if (action === 'remove') {
        const id = rest[1];
        if (!id) die('Usage: cleanmail webhooks remove <id>');
        const result = await client.deleteWebhook(id);
        if (json) print(result);
        else out('removed');
      } else {
        die('Usage: cleanmail webhooks <list|add|remove>');
      }
      break;
    }
    case 'account': {
      const action = rest[0];
      if (action === 'signup') {
        const [email, password] = rest;
        if (!email || !password) die('Usage: cleanmail account signup <email> <password>');
        const result = await client.signup({ email, password });
        if (json) print(result);
        else {
          const r = result as Record<string, unknown>;
          out(`account       ${String(r.email ?? email)}`);
          out(`api key       ${String(r.apiKey ?? '(check your email)')}`);
          if (r.emailSent === false) out(yellow('the verification email could not be sent'));
        }
      } else if (action === 'login') {
        const [email, password] = rest;
        if (!email || !password) die('Usage: cleanmail account login <email> <password>');
        const result = await client.login({ email, password });
        config.sessionToken = (result as Record<string, unknown>).sessionToken as string;
        saveConfig(config);
        if (json) print(result);
        else out(`signed in     ${email}`);
      } else if (action === 'whoami') {
        const me = await client.getMe();
        if (json) print(me);
        else {
          const m = me as Record<string, unknown>;
          const user = m.user as Record<string, unknown> | undefined;
          out(`email         ${String(user?.email)}`);
          out(`plan          ${String(user?.plan)}`);
        }
      } else if (action === 'verify') {
        const [email, code] = rest;
        if (!email || !code) die('Usage: cleanmail account verify <email> <code>');
        const result = await client.verifyAccount({ email, code });
        print(result);
      } else if (action === 'resend') {
        const email = rest[1] ?? rest[0];
        if (!email) die('Usage: cleanmail account resend <email>');
        print(await client.resendCode({ email }));
      } else if (action === 'forgot') {
        const email = rest[1] ?? rest[0];
        if (!email) die('Usage: cleanmail account forgot <email>');
        print(await client.forgotPassword({ email }));
      } else if (action === 'reset') {
        const [email, code, password] = rest.slice(1);
        if (!email || !code || !password) die('Usage: cleanmail account reset <email> <code> <password>');
        print(await client.resetPassword({ email, code, password }));
      } else {
        die('Usage: cleanmail account <signup|login|whoami|verify|resend|forgot|reset>');
      }
      break;
    }
    case 'config': {
      const action = rest[0];
      if (action === 'set-key') {
        const key = rest[1];
        if (!key) die('Usage: cleanmail config set-key <key>');
        config.apiKey = key;
        saveConfig(config);
        out(`saved         ${CONFIG_FILE}`);
      } else if (action === 'show') {
        print({
          configFile: CONFIG_FILE,
          hasApiKey: Boolean(config.apiKey),
          hasSessionToken: Boolean(config.sessionToken),
          baseUrl: config.baseUrl ?? 'https://cleanmail.dev',
        });
      } else if (action === 'clear') {
        saveConfig({});
        out(`cleared       ${CONFIG_FILE}`);
      } else {
        die('Usage: cleanmail config <set-key|show|clear>');
      }
      break;
    }
    default:
      die(`Unknown command "${command}". Run cleanmail --help.`);
  }
}

main().catch((error: unknown) => {
  if (error instanceof CleanMailError) {
    const code = error.code ? ` (${error.code})` : '';
    process.stderr.write(red('error') + ` ${error.message}${code}\n`);
    process.stderr.write(dim(`  ${error.request} -> HTTP ${error.status}\n`));
    process.exit(error.isRateLimited ? 3 : 1);
  }
  process.stderr.write(red('error') + ` ${(error as Error)?.message ?? String(error)}\n`);
  process.exit(1);
});
