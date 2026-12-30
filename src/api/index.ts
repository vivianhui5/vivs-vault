// Storage layer. Two modes:
//  - remote: the real app, talking to the server (signed in, Plaid, database)
//  - demo:   sample data in this browser only, used in development when no server is running
import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { Account, Transaction, VaultData } from '../types';
import { buildSeed } from '../data/seed';

/* ---------- demo (localStorage) ---------- */

const KEY = 'vivs-vault:v7';

export function loadDemo(): VaultData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as VaultData;
  } catch { /* fall through to sample data */ }
  const seed = buildSeed();
  saveDemo(seed);
  return seed;
}

export function saveDemo(data: VaultData): void {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* keep working in memory */ }
}

export function resetDemo(): VaultData {
  const seed = buildSeed();
  saveDemo(seed);
  return seed;
}

/* ---------- remote (server) ---------- */

export class SignedOut extends Error {}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`/api${path}`, {
    ...init,
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-vault': '1', ...(init.headers ?? {}) },
  });
  if (r.status === 401 && path !== '/login' && path !== '/enroll') {
    window.dispatchEvent(new Event('vault:signed-out'));
    throw new SignedOut();
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${r.status})`);
  return body as T;
}

export interface AuthState { setupComplete: boolean; needsPasskey: boolean; enrollOpen: boolean }
export type Session = ({ mode: 'remote'; authenticated: boolean } & AuthState) | { mode: 'demo' };

/** Is there a server? In a production build there always must be; demo mode is for development only. */
export async function session(): Promise<Session> {
  try {
    const r = await fetch('/api/session', { credentials: 'same-origin' });
    if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw new Error('no api');
    return { mode: 'remote', ...(await r.json()) };
  } catch (e) {
    if (import.meta.env.PROD) throw e;
    return { mode: 'demo' };
  }
}

/* ---------- passkeys (Face ID / Touch ID) ---------- */

/** A name for the passkey list, so you can tell your phone's from your laptop's. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Passkey';
}

function friendly(e: unknown): Error {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return new Error('Face ID / Touch ID was cancelled or timed out. Try again.');
  if (name === 'InvalidStateError') return new Error('This device already has a passkey for Viv’s Vault.');
  if (name === 'NotSupportedError' || name === 'SecurityError') return new Error('This browser can’t use passkeys here.');
  return e instanceof Error ? e : new Error('Something went wrong.');
}

async function withDevice<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (e) { throw friendly(e); }
}

export async function login(password: string) {
  const optionsJSON = await call<PublicKeyCredentialRequestOptionsJSON>('/login/options', { method: 'POST' });
  const response = await withDevice(() => startAuthentication({ optionsJSON }));
  return call<{ ok: true }>('/login', { method: 'POST', body: JSON.stringify({ password, response }) });
}

export async function enroll(password: string, code: string) {
  const optionsJSON = await call<PublicKeyCredentialCreationOptionsJSON>('/enroll/options', { method: 'POST' });
  const response = await withDevice(() => startRegistration({ optionsJSON }));
  return call<{ ok: true }>('/enroll', { method: 'POST', body: JSON.stringify({ password, code, response, label: deviceLabel() }) });
}

export interface Passkey { id: string; label: string | null; device_type: string | null; backed_up: boolean; created_at: string; last_used_at: string | null }
export const inviteDevice = () => call<{ code: string; minutes: number }>('/passkeys/invite', { method: 'POST' });
export const listPasskeys = () => call<Passkey[]>('/passkeys');
export const removePasskey = (id: string) => call(`/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });
export async function addPasskey() {
  const optionsJSON = await call<PublicKeyCredentialCreationOptionsJSON>('/passkeys/options', { method: 'POST' });
  const response = await withDevice(() => startRegistration({ optionsJSON }));
  return call<{ ok: true }>('/passkeys', { method: 'POST', body: JSON.stringify({ response, label: deviceLabel() }) });
}

export const logout = () => call('/logout', { method: 'POST' }).catch(() => {});
export const logoutEverywhere = () => call('/logout-all', { method: 'POST' });

export interface PlaidItem { item_id: string; institution_name: string; status: string; error: string | null; last_synced_at: string | null }
export interface RemoteVault { data: VaultData; items: PlaidItem[]; plaidConfigured: boolean; plaidEnv: string }

export const fetchVault = () => call<RemoteVault>('/vault');
export const syncAll = () => call<{ results: { institution: string; added?: number; error?: string }[] }>('/sync', { method: 'POST' });
export const linkToken = (itemId?: string, kind: 'bank' | 'investments' = 'bank') =>
  call<{ linkToken: string }>('/plaid/link-token', { method: 'POST', body: JSON.stringify({ itemId, kind }) });
export const exchangeToken = (publicToken: string) => call<{ itemId: string }>('/plaid/exchange', { method: 'POST', body: JSON.stringify({ publicToken }) });
export const removeItem = (itemId: string) => call(`/plaid/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' });

const TX_KEYS = ['name', 'categoryId', 'splitShare', 'splitWith', 'ignoreBudget', 'reimbursement', 'transfer', 'hidden', 'note', 'tags', 'locked'] as const;

/**
 * Sends only what changed between two snapshots of the app's data.
 * Removed optional fields go as null so the server clears them.
 */
export async function saveRemote(prev: VaultData, next: VaultData): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  if (prev.categories !== next.categories) jobs.push(call('/state/categories', { method: 'PUT', body: JSON.stringify(next.categories) }));
  if (prev.rules !== next.rules) jobs.push(call('/state/rules', { method: 'PUT', body: JSON.stringify(next.rules) }));
  if (prev.prefs !== next.prefs) jobs.push(call('/state/prefs', { method: 'PUT', body: JSON.stringify(next.prefs ?? {}) }));

  if (prev.transactions !== next.transactions) {
    const before = new Map(prev.transactions.map((t) => [t.id, t]));
    const now = new Set(next.transactions.map((t) => t.id));
    for (const t of next.transactions) {
      if (!t.manual || before.has(t.id)) continue;
      const { id, date, accountId, amount, name, categoryId, note, tags, splitShare, splitWith, ignoreBudget, reimbursement, transfer, locked } = t;
      const body = Object.fromEntries(Object.entries({ id, date, accountId, amount, name, categoryId, note, tags, splitShare, splitWith, ignoreBudget, reimbursement, transfer, locked }).filter(([, v]) => v !== undefined));
      jobs.push(call('/transactions', { method: 'POST', body: JSON.stringify(body) }));
    }
    for (const t of prev.transactions) {
      if (t.manual && !now.has(t.id)) jobs.push(call(`/transactions/${encodeURIComponent(t.id)}`, { method: 'DELETE' }));
    }
    const changes: { id: string; patch: Record<string, unknown> }[] = [];
    for (const t of next.transactions) {
      const old = before.get(t.id);
      if (!old || old === t) continue;
      const patch: Record<string, unknown> = {};
      for (const k of TX_KEYS) {
        const a = (old as Transaction)[k], b = t[k];
        if (JSON.stringify(a) !== JSON.stringify(b)) patch[k] = b === undefined ? null : b;
      }
      if (Object.keys(patch).length) changes.push({ id: t.id, patch });
    }
    for (let i = 0; i < changes.length; i += 1000) {
      jobs.push(call('/transactions', { method: 'PATCH', body: JSON.stringify(changes.slice(i, i + 1000)) }));
    }
  }

  if (prev.accounts !== next.accounts) {
    const before = new Map(prev.accounts.map((a) => [a.id, a]));
    for (const a of next.accounts) {
      const old = before.get(a.id) as Account | undefined;
      if (!old || old === a) continue;
      const patch: Record<string, unknown> = {};
      if (!!old.isParent !== !!a.isParent) patch.isParent = !!a.isParent;
      if (old.color !== a.color) patch.color = a.color;
      if (old.name !== a.name) patch.name = a.name;
      if (Object.keys(patch).length) jobs.push(call(`/accounts/${encodeURIComponent(a.id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
    }
  }
  await Promise.all(jobs);
}
