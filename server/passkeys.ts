// Passkeys (WebAuthn): Face ID / Touch ID as the second factor.
// The server stores only public keys; signing happens in your device's secure hardware,
// and a passkey is bound to this site's domain, so a look-alike phishing site can't use it.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { Db } from './db';
import { env } from './env';

const RP_ID = new URL(env.origin).hostname;
const RP_NAME = 'Viv’s Vault';
const USER_ID = new TextEncoder().encode('vivs-vault-owner');
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_OPEN_CHALLENGES_PER_IP = 10;

type Kind = 'auth' | 'reg';
type Row = { id: string; public_key: string; counter: number; transports: string[] | null };

const b64u = (u: Uint8Array) => Buffer.from(u).toString('base64url');
const fromB64u = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

export async function passkeyCount(db: Db) {
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from passkeys');
  return n;
}

async function storeChallenge(db: Db, challenge: string, kind: Kind, ip: string) {
  await db.query('delete from webauthn_challenges where expires_at < now()');
  const [{ n }] = await db.query<{ n: number }>(
    'select count(*)::int as n from webauthn_challenges where ip = $1', [ip]);
  if (n >= MAX_OPEN_CHALLENGES_PER_IP) return false;
  await db.query('insert into webauthn_challenges (challenge, kind, ip, expires_at) values ($1, $2, $3, $4)',
    [challenge, kind, ip, new Date(Date.now() + CHALLENGE_TTL_MS)]);
  return true;
}

/** Takes the challenge out of the browser's response and burns it, so each one works once. */
async function consumeChallenge(db: Db, clientDataJSON: unknown, kind: Kind, ip: string): Promise<string | null> {
  if (typeof clientDataJSON !== 'string' || clientDataJSON.length > 4096) return null;
  let challenge: unknown;
  try { challenge = JSON.parse(Buffer.from(clientDataJSON, 'base64url').toString('utf8')).challenge; } catch { return null; }
  if (typeof challenge !== 'string' || challenge.length > 200) return null;
  const rows = await db.query<{ ip: string }>(
    'delete from webauthn_challenges where challenge = $1 and kind = $2 and expires_at > now() returning ip', [challenge, kind]);
  return rows[0] && rows[0].ip === ip ? challenge : null;
}

async function allPasskeys(db: Db) {
  return db.query<Row>('select id, public_key, counter, transports from passkeys');
}

/* ---------- registering a passkey ---------- */

export async function registrationOptions(db: Db, ip: string) {
  const existing = await allPasskeys(db);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID: RP_ID,
    userID: USER_ID,
    userName: 'owner',
    userDisplayName: 'Viv’s Vault',
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: (p.transports ?? undefined) as never })),
    // 'required' means the device must check it's you (Face ID, Touch ID or device passcode), not just a tap.
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
  });
  return (await storeChallenge(db, options.challenge, 'reg', ip)) ? options : null;
}

export async function verifyRegistration(db: Db, response: unknown, ip: string): Promise<{
  id: string; publicKey: string; counter: number; transports: string[]; deviceType: string; backedUp: boolean;
} | null> {
  const r = response as RegistrationResponseJSON | null;
  const challenge = await consumeChallenge(db, r?.response?.clientDataJSON, 'reg', ip);
  if (!challenge) return null;
  try {
    const v = await verifyRegistrationResponse({
      response: r!,
      expectedChallenge: challenge,
      expectedOrigin: env.origin,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });
    if (!v.verified) return null;
    const { credential, credentialDeviceType, credentialBackedUp } = v.registrationInfo;
    return {
      id: credential.id,
      publicKey: b64u(credential.publicKey),
      counter: credential.counter,
      transports: credential.transports ?? [],
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
    };
  } catch {
    return null;
  }
}

export async function savePasskey(db: Db, p: NonNullable<Awaited<ReturnType<typeof verifyRegistration>>>, label: string) {
  await db.query(
    `insert into passkeys (id, public_key, counter, transports, device_type, backed_up, label)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [p.id, p.publicKey, p.counter, JSON.stringify(p.transports), p.deviceType, p.backedUp, label.slice(0, 60)]);
}

/* ---------- signing in with a passkey ---------- */

export async function authenticationOptions(db: Db, ip: string) {
  const keys = await allPasskeys(db);
  const options = await generateAuthenticationOptions({
    rpID: RP_ID,
    allowCredentials: keys.map((p) => ({ id: p.id, transports: (p.transports ?? undefined) as never })),
    userVerification: 'required',
  });
  return (await storeChallenge(db, options.challenge, 'auth', ip)) ? options : null;
}

export async function verifyAuthentication(db: Db, response: unknown, ip: string): Promise<boolean> {
  const r = response as AuthenticationResponseJSON | null;
  const challenge = await consumeChallenge(db, r?.response?.clientDataJSON, 'auth', ip);
  if (!challenge || typeof r?.id !== 'string') return false;
  const [key] = await db.query<Row>('select id, public_key, counter, transports from passkeys where id = $1', [r.id]);
  if (!key) return false;
  try {
    const v = await verifyAuthenticationResponse({
      response: r,
      expectedChallenge: challenge,
      expectedOrigin: env.origin,
      expectedRPID: RP_ID,
      requireUserVerification: true,
      credential: {
        id: key.id,
        publicKey: fromB64u(key.public_key),
        counter: Number(key.counter),
        transports: (key.transports ?? undefined) as never,
      },
    });
    if (!v.verified) return false;
    await db.query('update passkeys set counter = $1, last_used_at = now() where id = $2',
      [v.authenticationInfo.newCounter, key.id]);
    return true;
  } catch {
    return false;
  }
}
