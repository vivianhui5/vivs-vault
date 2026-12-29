// Creates (or replaces) the one login: a password, plus a one-time setup code you use
// in the browser to register your passkey (Face ID / Touch ID).
// Run on your own machine against the same DATABASE_URL the server uses:
//   npm run owner:setup
// Re-running it changes the password, removes all passkeys and signs out every session.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { hashPassword, newSetupCode, sha256 } from '../crypto';
import { openDb } from '../db';
import { audit } from '../auth';

const lines: string[] = [];
let waiting: ((s: string) => void) | null = null;
let muted = false;
const out = new Writable({ write(chunk, _e, cb) { if (!muted) process.stdout.write(chunk); cb(); } });
const rl = createInterface({ input: process.stdin, output: out, terminal: process.stdin.isTTY });
rl.on('line', (l) => { if (waiting) { const w = waiting; waiting = null; w(l); } else lines.push(l); });

function ask(q: string, hidden = false): Promise<string> {
  process.stdout.write(q);
  muted = hidden && !!process.stdin.isTTY;
  return new Promise((res) => {
    const done = (s: string) => { if (muted) process.stdout.write('\n'); muted = false; res(s); };
    const next = lines.shift();
    if (next !== undefined) done(next); else waiting = done;
  });
}

const db = await openDb();
const existing = (await db.query('select 1 from owner where id = 1')).length > 0;
console.log(existing
  ? '\nThis replaces your password, removes your passkeys, and signs out all sessions.\n'
  : '\nSetting up the only login for Viv’s Vault.\n');

let pw = '';
for (;;) {
  pw = await ask('New password (at least 14 characters; a long passphrase is best): ', true);
  if (pw.length < 14) { console.log('Too short.'); continue; }
  if (/^(.)\1+$/.test(pw) || /^(password|123456)/i.test(pw)) { console.log('Too easy to guess.'); continue; }
  const again = await ask('Type it again: ', true);
  if (again !== pw) { console.log('They didn’t match.'); continue; }
  break;
}

const code = newSetupCode();
const hash = await hashPassword(pw);
await db.tx(async (q) => {
  await q.query(
    `insert into owner (id, password_hash, enroll_hash, enroll_expires_at) values (1, $1, $2, now() + interval '30 minutes')
     on conflict (id) do update set password_hash = excluded.password_hash, enroll_hash = excluded.enroll_hash,
       enroll_expires_at = excluded.enroll_expires_at, totp_secret_enc = null, updated_at = now()`,
    [hash, sha256(code.replace(/-/g, ''))]);
  await q.query('delete from passkeys');
  await q.query('delete from webauthn_challenges');
  await q.query('delete from sessions');
  await q.query('delete from auth_failures');
});
await audit(db, existing ? 'owner.reset' : 'owner.created', 'cli');
console.log(`
✦ Password saved. Now open the app in your browser and choose "Set up Face ID".
  Enter your password and this one-time setup code (it works once, for 30 minutes):

      ${code}

  Your device will ask for Face ID or Touch ID to create the passkey.
  If the code expires, just run npm run owner:setup again.
`);
rl.close();
await db.close();
