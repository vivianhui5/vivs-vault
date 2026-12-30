// App data: categories, rules and preferences as JSON documents, transactions with your
// edits merged in. Every write is checked against an allow-list before it is stored.
import type { Category, Rule, Transaction, VaultData, Prefs } from '../src/types';
import { buildSeed } from '../src/data/seed';
import type { Db } from './db';
import { listAccounts } from './plaid';

export const STATE_KEYS = ['categories', 'rules', 'prefs'] as const;
export type StateKey = (typeof STATE_KEYS)[number];

function defaults(key: StateKey): unknown {
  // Start from the same categories and rules as the sample data; you can change them all.
  if (key === 'categories') return buildSeed().categories;
  if (key === 'rules') return buildSeed().rules.filter((r) => !r.conditions.some((c) => c.field === 'account'));
  return {};
}

export async function getState<T>(db: Db, key: StateKey): Promise<T> {
  const [row] = await db.query<{ value: T }>('select value from app_state where key = $1', [key]);
  if (row) return row.value;
  const v = defaults(key) as T;
  await db.query('insert into app_state (key, value) values ($1, $2) on conflict (key) do nothing', [key, JSON.stringify(v)]);
  return v;
}

export async function putState(db: Db, key: StateKey, value: unknown) {
  await db.query(
    'insert into app_state (key, value, updated_at) values ($1, $2, now()) on conflict (key) do update set value = excluded.value, updated_at = now()',
    [key, JSON.stringify(value)]);
}

export async function vault(db: Db): Promise<VaultData> {
  const [categories, rules, accounts, prefs] = await Promise.all([
    getState<Category[]>(db, 'categories'), getState<Rule[]>(db, 'rules'), listAccounts(db), getState<Prefs>(db, 'prefs'),
  ]);
  const rows = await db.query<{ id: string; account_id: string; date: string; raw_name: string; amount: number; pending: boolean; data: Partial<Transaction> }>(
    'select id, account_id, date, raw_name, amount, pending, data from transactions where removed = false order by date desc, created_at desc limit 20000');
  const transactions: Transaction[] = rows.map((r) => ({
    name: r.raw_name, categoryId: null, ...r.data,
    id: r.id, accountId: r.account_id, date: String(r.date).slice(0, 10), rawName: r.raw_name, amount: Number(r.amount),
    ...(r.pending ? { pending: true } : {}),
  }));
  return { accounts, categories, rules, transactions, prefs };
}

/* ---------- validation ---------- */

const str = (v: unknown, max = 200) => typeof v === 'string' && v.length <= max;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9;
const bool = (v: unknown) => typeof v === 'boolean';
const opt = (v: unknown, f: (x: unknown) => boolean) => v === undefined || v === null || f(v);

const TX_FIELDS: Record<string, (v: unknown) => boolean> = {
  name: (v) => str(v, 120),
  categoryId: (v) => v === null || str(v, 64),
  splitShare: (v) => opt(v, num),
  splitWith: (v) => opt(v, (x) => Number.isInteger(x) && (x as number) >= 2 && (x as number) <= 50),
  ignoreBudget: (v) => opt(v, bool),
  reimbursement: (v) => opt(v, bool),
  transfer: (v) => opt(v, bool),
  hidden: (v) => opt(v, bool),
  note: (v) => opt(v, (x) => str(x, 2000)),
  tags: (v) => opt(v, (x) => Array.isArray(x) && x.length <= 30 && x.every((t) => str(t, 40))),
  locked: (v) => opt(v, (x) => Array.isArray(x) && x.every((t) => typeof t === 'string' && t in TX_FIELDS)),
};

export function cleanTxPatch(p: unknown): Partial<Transaction> | null {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    const check = TX_FIELDS[k];
    if (!check || !check(v)) return null;
    out[k] = v === null && k !== 'categoryId' ? undefined : v;
  }
  return out as Partial<Transaction>;
}

export async function patchTransactions(db: Db, items: { id: string; patch: Partial<Transaction> }[]) {
  await db.tx(async (q) => {
    for (const { id, patch } of items) {
      const [row] = await q.query<{ data: Record<string, unknown> }>('select data from transactions where id = $1', [id]);
      if (!row) continue;
      const data: Record<string, unknown> = { ...row.data, ...patch };
      for (const k of Object.keys(data)) if (data[k] === undefined) delete data[k];
      await q.query('update transactions set data = $2, updated_at = now() where id = $1', [id, JSON.stringify(data)]);
    }
  });
}

const CATEGORY_OK = (c: unknown) => {
  const x = c as Record<string, unknown>;
  return !!x && str(x.id, 64) && str(x.name, 60) && ['income', 'expense', 'saving'].includes(x.kind as string) &&
    str(x.group, 60) && str(x.color, 40) && opt(x.icon, (v) => str(v, 60)) && (x.amount === null || num(x.amount)) &&
    ['weekly', 'biweekly', 'monthly', 'yearly'].includes(x.period as string) && bool(x.rollover) && bool(x.isBucket);
};
const RULE_OK = (r: unknown) => {
  const x = r as Record<string, unknown>;
  return !!x && str(x.id, 64) && str(x.name, 120) && bool(x.enabled) &&
    Array.isArray(x.conditions) && x.conditions.length <= 20 && Array.isArray(x.actions) && x.actions.length <= 20;
};

export function validState(key: StateKey, v: unknown): boolean {
  if (JSON.stringify(v).length > 500_000) return false;
  if (key === 'categories') return Array.isArray(v) && v.length <= 300 && v.every(CATEGORY_OK);
  if (key === 'rules') return Array.isArray(v) && v.length <= 500 && v.every(RULE_OK);
  // prefs: only known keys, with sane sizes.
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = v as Record<string, unknown>;
  if (Object.keys(p).some((k) => !['hiddenRecurring', 'cancelledRecurring', 'recurringFreq'].includes(k))) return false;
  const h = p.hiddenRecurring;
  const hiddenOk = h === undefined || (Array.isArray(h) && h.length <= 1000 && h.every((x) => typeof x === 'string' && x.length <= 120));
  const c = p.cancelledRecurring;
  const cancelledOk = c === undefined || (!!c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).length <= 1000
    && Object.entries(c).every(([k, d]) => k.length <= 120 && typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)));
  const f = p.recurringFreq;
  const FREQS = ['weekly', 'every 2 weeks', 'monthly', 'every 3 months', 'yearly'];
  const freqOk = f === undefined || (!!f && typeof f === 'object' && !Array.isArray(f) && Object.keys(f).length <= 1000
    && Object.entries(f).every(([k, v]) => k.length <= 120 && typeof v === 'string' && FREQS.includes(v)));
  return hiddenOk && cancelledOk && freqOk;
}

/* ---------- transactions you add by hand (cash, Venmo balance…) ---------- */

export const MANUAL_ID = /^manual-[a-z0-9-]{4,40}$/;
export const CASH_ACCOUNT = 'manual-cash';
export const PARENTS_ACCOUNT = 'manual-parents';

export function cleanManualTx(b: unknown) {
  const x = b as Record<string, unknown> | null;
  if (!x || typeof x !== 'object') return null;
  const { id, date, accountId, amount, ...rest } = x;
  if (typeof id !== 'string' || !MANUAL_ID.test(id)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return null;
  if (typeof accountId !== 'string' || accountId.length > 100) return null;
  if (!num(amount) || amount === 0) return null;
  const data = cleanTxPatch(rest);
  if (!data || typeof data.name !== 'string' || !data.name.trim()) return null;
  return { id, date, accountId, amount: Math.round((amount as number) * 100) / 100, data };
}

export async function addManualTx(db: Db, t: NonNullable<ReturnType<typeof cleanManualTx>>) {
  if (t.accountId === CASH_ACCOUNT) {
    await db.query(
      `insert into accounts (id, item_id, institution, name, mask, type, balance, color)
       values ($1, null, 'Cash', 'Cash', '', 'checking', 0, '#B9D7A8') on conflict (id) do nothing`, [CASH_ACCOUNT]);
  }
  if (t.accountId === PARENTS_ACCOUNT) {
    // Your parents paying from an account you don't connect: kept apart like their card.
    await db.query(
      `insert into accounts (id, item_id, institution, name, mask, type, balance, color, is_parent)
       values ($1, null, 'Parents', 'Parents (other)', '', 'credit', 0, '#C9C1D3', true) on conflict (id) do nothing`, [PARENTS_ACCOUNT]);
  }
  const [acct] = await db.query('select id from accounts where id = $1', [t.accountId]);
  if (!acct) return false;
  await db.query(
    `insert into transactions (id, account_id, date, raw_name, amount, pending, data) values ($1, $2, $3, $4, $5, false, $6)`,
    [t.id, t.accountId, t.date, t.data.name, t.amount, JSON.stringify({ ...t.data, manual: true })]);
  return true;
}
