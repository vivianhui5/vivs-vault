// Encryption at rest, password hashing, session tokens and the one-time setup code.
// Only Node's built-in crypto: no native modules, nothing to keep patched.
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { env } from './env';

/* ---------- AES-256-GCM for Plaid access tokens ---------- */

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', env.encryptionKey, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join(':');
}

export function decrypt(blob: string): string {
  const [v, iv, tag, ct] = blob.split(':');
  if (v !== 'v1') throw new Error('Unknown ciphertext version');
  const d = createDecipheriv('aes-256-gcm', env.encryptionKey, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}

/* ---------- Password hashing: scrypt, N=2^17 (OWASP recommendation) ---------- */

const N = 2 ** 17, R = 8, P = 1, KEYLEN = 64;

function scryptAsync(pw: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((res, rej) =>
    scrypt(pw.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))),
  );
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const k = await scryptAsync(pw, salt, N, R, P);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${k.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const k = await scryptAsync(pw, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));
  const want = Buffer.from(hash, 'base64');
  return k.length === want.length && timingSafeEqual(k, want);
}

/** Burns the same time as a real check, so a wrong password and no account look alike. */
export async function dummyVerify(): Promise<void> {
  await scryptAsync('x', randomBytes(16), N, R, P);
}

/* ---------- Session tokens: random, stored only as a hash ---------- */

export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/* ---------- One-time setup code for registering the first passkey ---------- */

// No 0/O/1/I so it's easy to read off a terminal.
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 12 random characters (~60 bits), shown as XXXX-XXXX-XXXX. */
export function newSetupCode(): string {
  let out = '';
  for (const b of randomBytes(12)) out += CODE_CHARS[b % CODE_CHARS.length];
  return out.match(/.{4}/g)!.join('-');
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
