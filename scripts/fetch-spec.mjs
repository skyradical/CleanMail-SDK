#!/usr/bin/env node
/**
 * Refresh openapi.json from the live API.
 *
 * The snapshot in this repository is what the types are generated from and
 * what the contract test compares against the live description, so refresh it
 * whenever the API changes - and commit the result.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const baseUrl = process.env.CLEANMAIL_BASE_URL ?? 'https://cleanmail.dev';
const url = `${baseUrl}/openapi.json`;

const response = await fetch(url);
if (!response.ok) {
  console.error(`could not fetch ${url}: HTTP ${response.status}`);
  process.exit(1);
}
const text = await response.text();
JSON.parse(text);
writeFileSync(join(here, '..', 'openapi.json'), text);
console.log(`wrote openapi.json (${text.length} bytes) from ${url}`);
