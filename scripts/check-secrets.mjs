#!/usr/bin/env node
// Blocks commits that contain secrets. Runs on staged files from the pre-commit hook,
// or on every tracked file with `npm run check-secrets -- --all`.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const all = process.argv.includes('--all');
const files = execSync(all ? 'git ls-files' : 'git diff --cached --name-only --diff-filter=ACM', { encoding: 'utf8' })
  .split('\n').filter(Boolean);

const forbiddenFiles = [/(^|\/)\.env($|\.(?!example$))/, /\.pem$/, /\.key$/, /^data\//, /\.(db|sqlite)$/];
const patterns = [
  [/access-(sandbox|development|production)-[0-9a-f-]{20,}/i, 'Plaid access token'],
  [/public-(sandbox|development|production)-[0-9a-f-]{20,}/i, 'Plaid public token'],
  [/PLAID_SECRET\s*=\s*['"]?[0-9a-f]{20,}/i, 'Plaid secret'],
  [/PLAID_CLIENT_ID\s*=\s*['"]?[0-9a-f]{20,}/i, 'Plaid client id'],
  [/ENCRYPTION_KEY\s*=\s*['"]?[A-Za-z0-9+/]{40,}={0,2}/, 'Encryption key'],
  [/postgres(ql)?:\/\/[^:\s]+:[^@\s]+@/i, 'Database URL with password'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'Private key'],
  [/\b(sk|rk)_live_[0-9a-zA-Z]{16,}/, 'Live API key'],
];

const problems = [];
for (const f of files) {
  if (forbiddenFiles.some((r) => r.test(f))) { problems.push(`${f}: this file type must never be committed`); continue; }
  if (!existsSync(f)) continue;
  let text;
  try { text = readFileSync(f, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue; // binary
  text.split('\n').forEach((line, i) => {
    for (const [re, what] of patterns) if (re.test(line)) problems.push(`${f}:${i + 1}: looks like a ${what}`);
  });
}

if (problems.length) {
  console.error('\n✋ Possible secrets found. Nothing was committed.\n');
  for (const p of problems) console.error('  ' + p);
  console.error('\nMove real values into .env (git ignores it). If this is a false alarm, adjust scripts/check-secrets.mjs.\n');
  process.exit(1);
}
if (all) console.log(`No secrets found in ${files.length} tracked files.`);
