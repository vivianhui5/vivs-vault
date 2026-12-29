// One owner, password + passkey (Face ID / Touch ID), server-side sessions.
// There is no sign-up page: the owner is created from the command line (npm run owner:setup),
// so nobody who finds the URL can claim it.
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { getConnInfo } from '@hono/node-server/conninfo';
import { dummyVerify, newToken, safeEqual, sha256, verifyPassword } from './crypto';
import { savePasskey, verifyAuthentication, verifyRegistration } from './passkeys';
import type { Db } from './db';
import { env } from './env';

export const COOKIE = env.prod ? '__Host-vv_session' : 'vv_session';
const IDLE_MS = 12 * 60 * 60 * 1000; // signed out after 12 h without use
const ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000; // and always after 7 days
const MAX_FAILS_PER_IP = 5; // per 15 minutes
const MAX_FAILS_GLOBAL = 100; // per hour from anywhere; high enough that nobody can lock you out on purpose

export function clientIp(c: Context): string {
  // Behind a host's proxy, set TRUST_PROXY=1 so the real client address is used.
  if (process.env.TRUST_PROXY === '1') {
    const fwd = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (fwd) return fwd;
  }
  try { return getConnInfo(c).remote.address ?? 'unknown'; } catch { return 'unknown'; }
}

export async function audit(db: Db, event: string, ip: string | null, detail?: object) {
  await db.query('insert into audit_log (event, ip, detail) values ($1, $2, $3)', [event, ip, detail ? JSON.stringify(detail) : null]);
}

export async function ownerExists(db: Db) {
  return (await db.query('select 1 from owner where id = 1')).length > 0;
}

type LoginResult = { ok: true; token: string } | { ok: false; status: 401 | 429; error: string };
const THROTTLED = { ok: false, status: 429, error: 'Too many attempts. Try again in a while.' } as const;

async function throttled(db: Db, ip: string) {
  const [{ n: ipFails }] = await db.query<{ n: number }>(
    "select count(*)::int as n from auth_failures where ip = $1 and at > now() - interval '15 minutes'", [ip]);
  const [{ n: allFails }] = await db.query<{ n: number }>(
    "select count(*)::int as n from auth_failures where at > now() - interval '1 hour'");
  if (ipFails >= MAX_FAILS_PER_IP || allFails >= MAX_FAILS_GLOBAL) {
    await audit(db, 'login.throttled', ip);
    return true;
  }
  return false;
}

async function failed(db: Db, ip: string, event: string, error: string): Promise<LoginResult> {
  await db.query('insert into auth_failures (ip) values ($1)', [ip]);
  await audit(db, event, ip);
  return { ok: false, status: 401, error };
}

async function startSession(db: Db, ip: string, ua: string, event: string): Promise<LoginResult> {
  await db.query('delete from auth_failures where ip = $1', [ip]);
  const token = newToken();
  await db.query(
    'insert into sessions (token_hash, expires_at, ip, user_agent) values ($1, $2, $3, $4)',
    [sha256(token), new Date(Date.now() + ABSOLUTE_MS), ip, ua.slice(0, 200)]);
  await audit(db, event, ip);
  return { ok: true, token };
}

/**
 * Password and passkey are checked together in one request, and any failure gets the same
 * answer, so nobody can learn whether the password alone was right.
 */
export async function login(db: Db, password: string, response: unknown, ip: string, ua: string): Promise<LoginResult> {
  if (await throttled(db, ip)) return THROTTLED;
  const [owner] = await db.query<{ password_hash: string }>('select password_hash from owner where id = 1');
  const pwOk = owner ? await verifyPassword(password, owner.password_hash) : (await dummyVerify(), false);
  // The passkey is always checked too (and its challenge burned), even after a wrong password.
  const keyOk = await verifyAuthentication(db, response, ip);
  if (!pwOk || !keyOk) return failed(db, ip, 'login.failed', 'That didn’t work. Check your password and try again.');
  return startSession(db, ip, ua, 'login.ok');
}

/** First sign-in after `npm run owner:setup`: password + the one-time setup code registers your passkey. */
export async function enroll(db: Db, password: string, code: string, response: unknown, label: string, ip: string, ua: string): Promise<LoginResult> {
  if (await throttled(db, ip)) return THROTTLED;
  const [owner] = await db.query<{ password_hash: string; enroll_hash: string | null; enroll_expires_at: Date | null }>(
    'select password_hash, enroll_hash, enroll_expires_at from owner where id = 1');
  const pwOk = owner ? await verifyPassword(password, owner.password_hash) : (await dummyVerify(), false);
  const cleaned = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codeOk = !!owner?.enroll_hash && !!owner.enroll_expires_at
    && new Date(owner.enroll_expires_at).getTime() > Date.now()
    && safeEqual(sha256(cleaned), owner.enroll_hash);
  const key = await verifyRegistration(db, response, ip);
  if (!pwOk || !codeOk || !key) return failed(db, ip, 'enroll.failed', 'That didn’t work. Check your password and setup code.');
  await savePasskey(db, key, label || 'First passkey');
  await db.query('update owner set enroll_hash = null, enroll_expires_at = null where id = 1');
  await audit(db, 'passkey.added', ip, { label });
  return startSession(db, ip, ua, 'login.ok');
}

export function setSessionCookie(c: Context, token: string) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: env.prod,
    sameSite: 'Strict',
    path: '/',
    maxAge: ABSOLUTE_MS / 1000,
  });
}

export async function currentSession(db: Db, c: Context): Promise<string | null> {
  const token = getCookie(c, COOKIE);
  if (!token || token.length > 100) return null;
  const h = sha256(token);
  const [s] = await db.query<{ last_seen_at: Date; expires_at: Date }>(
    'select last_seen_at, expires_at from sessions where token_hash = $1', [h]);
  if (!s) return null;
  const now = Date.now();
  if (new Date(s.expires_at).getTime() < now || new Date(s.last_seen_at).getTime() + IDLE_MS < now) {
    await db.query('delete from sessions where token_hash = $1', [h]);
    return null;
  }
  await db.query('update sessions set last_seen_at = now() where token_hash = $1', [h]);
  return h;
}

export async function logout(db: Db, c: Context, everywhere = false) {
  const token = getCookie(c, COOKIE);
  if (everywhere) await db.query('delete from sessions');
  else if (token) await db.query('delete from sessions where token_hash = $1', [sha256(token)]);
  deleteCookie(c, COOKIE, { path: '/', secure: env.prod });
}

/** Blocks everything under it unless signed in. */
export const requireAuth = (db: Db): MiddlewareHandler => async (c, next) => {
  if (!(await currentSession(db, c))) return c.json({ error: 'Signed out' }, 401);
  await next();
};

/**
 * Cross-site request protection on top of SameSite=Strict cookies: writes must come
 * from our own origin and carry a custom header, which other sites can't add.
 */
export const csrfGuard: MiddlewareHandler = async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    if (origin && origin !== env.origin) return c.json({ error: 'Bad origin' }, 403);
    if (c.req.header('x-vault') !== '1') return c.json({ error: 'Missing header' }, 403);
  }
  await next();
};

export async function pruneAuthTables(db: Db) {
  await db.query("delete from auth_failures where at < now() - interval '1 day'");
  await db.query('delete from sessions where expires_at < now()');
  await db.query('delete from webauthn_challenges where expires_at < now()');
}
