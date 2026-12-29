// Plaid: Link tokens, token exchange, and incremental transaction sync.
// Read-only by construction: the only products ever requested are Transactions and Investments,
// which can see balances, holdings and history but cannot move money or place trades.
// Transfer, Auth and Payment Initiation are never requested.
// Access tokens are encrypted before they touch the database and never leave the server.
import { Configuration, CountryCode, PlaidApi, PlaidEnvironments, Products } from 'plaid/legacy';
import type { AccountBase, Transaction as PlaidTx } from 'plaid/legacy';
import type { Account, AccountType, Category, Rule, Transaction } from '../src/types';
import { applyRules } from '../src/logic/rules';
import { decrypt, encrypt } from './crypto';
import type { Db } from './db';
import { env } from './env';
import { getState } from './state';

let client: PlaidApi | null = null;
export function plaid(): PlaidApi {
  if (!env.plaid.configured) throw new Error('Plaid keys are not set');
  client ??= new PlaidApi(new Configuration({
    basePath: PlaidEnvironments[env.plaid.env],
    baseOptions: { headers: { 'PLAID-CLIENT-ID': env.plaid.clientId, 'PLAID-SECRET': env.plaid.secret } },
  }));
  return client;
}

export type LinkKind = 'bank' | 'investments';

export async function linkToken(db: Db, itemId?: string, kind: LinkKind = 'bank'): Promise<string> {
  const base = {
    user: { client_user_id: 'owner' },
    client_name: 'Viv’s Vault',
    country_codes: [CountryCode.Us],
    language: 'en',
    ...(env.plaid.redirectUri ? { redirect_uri: env.plaid.redirectUri } : {}),
  };
  if (itemId) {
    // Update mode: re-authenticate an existing bank login.
    const [it] = await db.query<{ access_token_enc: string }>('select access_token_enc from plaid_items where item_id = $1', [itemId]);
    if (!it) throw new Error('Unknown item');
    const r = await plaid().linkTokenCreate({ ...base, access_token: decrypt(it.access_token_enc) });
    return r.data.link_token;
  }
  // A bank (checking, cards) needs Transactions; Investments is picked up too where the
  // institution has it, as with Schwab. A retirement-only provider (a 401(k) site) needs
  // Investments, so it gets its own button, with Transactions optional.
  const [required, optional] = kind === 'investments'
    ? [Products.Investments, Products.Transactions]
    : [Products.Transactions, Products.Investments];
  const r = await plaid().linkTokenCreate({
    ...base,
    products: [required],
    optional_products: [optional],
    transactions: { days_requested: 730 },
  });
  return r.data.link_token;
}

export async function exchange(db: Db, publicToken: string): Promise<string> {
  const { data } = await plaid().itemPublicTokenExchange({ public_token: publicToken });
  const item = await plaid().itemGet({ access_token: data.access_token });
  const instId = item.data.item.institution_id ?? null;
  let instName = 'Bank';
  if (instId) {
    try {
      const inst = await plaid().institutionsGetById({ institution_id: instId, country_codes: [CountryCode.Us] });
      instName = inst.data.institution.name;
    } catch { /* keep the fallback name */ }
  }
  await db.query(
    `insert into plaid_items (item_id, institution_id, institution_name, access_token_enc) values ($1, $2, $3, $4)
     on conflict (item_id) do update set access_token_enc = excluded.access_token_enc, status = 'ok', error = null`,
    [data.item_id, instId, instName, encrypt(data.access_token)]);
  return data.item_id;
}

const PASTELS = ['#A9D3F2', '#B8E6D3', '#F4A9C8', '#D7C6E8', '#F7D9A8', '#86CFB3', '#F6B48F', '#C9C1D3'];

function accountType(a: AccountBase): AccountType {
  if (a.type === 'credit' || a.type === 'loan') return 'credit';
  if (a.type === 'investment') return 'investment';
  return a.subtype === 'savings' || a.subtype === 'cd' || a.subtype === 'money market' ? 'savings' : 'checking';
}

async function upsertAccounts(db: Db, itemId: string, institution: string, accts: AccountBase[]) {
  const [{ n }] = await db.query<{ n: number }>('select count(*)::int as n from accounts');
  let i = n;
  for (const a of accts) {
    const t = accountType(a);
    // Card balances are what you owe: store them negative like the rest of the app.
    const bal = a.balances.current == null ? null : t === 'credit' ? -a.balances.current : a.balances.current;
    await db.query(
      `insert into accounts (id, item_id, institution, name, official_name, mask, type, subtype, balance, available, currency, color)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       on conflict (id) do update set name = excluded.name, official_name = excluded.official_name, mask = excluded.mask,
         type = excluded.type, subtype = excluded.subtype, balance = excluded.balance, available = excluded.available, updated_at = now()`,
      [a.account_id, itemId, institution, a.name, a.official_name ?? null, a.mask ?? '', t, a.subtype ?? null, bal,
        a.balances.available ?? null, a.balances.iso_currency_code ?? 'USD', PASTELS[i++ % PASTELS.length]]);
  }
}

/** Plaid's category to one of yours, when no rule decides. */
function guessCategory(p: PlaidTx, cats: Category[]): string | null {
  const pfc = p.personal_finance_category;
  const primary = pfc?.primary ?? '';
  const detailed = pfc?.detailed ?? '';
  const has = (id: string) => (cats.some((c) => c.id === id) ? id : null);
  if (primary === 'TRANSFER_IN' || primary === 'TRANSFER_OUT' || primary === 'LOAN_PAYMENTS') return null;
  if (detailed.includes('INTEREST')) return has('interest');
  if (primary === 'INCOME') return has('income-other');
  if (detailed === 'FOOD_AND_DRINK_COFFEE') return has('coffee');
  if (detailed === 'FOOD_AND_DRINK_GROCERIES') return has('groceries');
  if (primary === 'FOOD_AND_DRINK') return has('dining');
  if (primary === 'TRAVEL') return has('travel');
  if (primary === 'RENT_AND_UTILITIES') return has('housing');
  if (primary === 'MEDICAL' || primary === 'PERSONAL_CARE') return has('health');
  if (primary === 'ENTERTAINMENT') return detailed.includes('MUSIC') || detailed.includes('EVENTS') ? has('concerts') : has('activities');
  if (primary === 'GENERAL_MERCHANDISE') return has('shopping');
  if (detailed.includes('SUBSCRIPTION') || detailed.includes('STREAMING')) return has('subscriptions');
  return has('other');
}

/** Zelle and Venmo are payments to other people, not moves between your own accounts. */
const P2P = /\b(zelle|venmo)\b/i;
function isP2P(p: PlaidTx) {
  const names = [p.original_description, p.name, p.merchant_name, ...(p.counterparties ?? []).map((c) => c.name)];
  return names.some((n) => !!n && P2P.test(n));
}

function isTransfer(p: PlaidTx) {
  const primary = p.personal_finance_category?.primary ?? '';
  // Money you send with Zelle or Venmo counts as spending; money coming in stays out of spending either way.
  if (p.amount > 0 && isP2P(p)) return false;
  return primary === 'TRANSFER_IN' || primary === 'TRANSFER_OUT' || primary === 'LOAN_PAYMENTS';
}

/** Pulls everything new since the last cursor for one bank login. */
export async function syncItem(db: Db, itemId: string): Promise<{ added: number; modified: number; removed: number }> {
  const [it] = await db.query<{ access_token_enc: string; cursor: string | null; institution_name: string }>(
    'select access_token_enc, cursor, institution_name from plaid_items where item_id = $1', [itemId]);
  if (!it) throw new Error('Unknown item');
  const access_token = decrypt(it.access_token_enc);

  try {
    const accts = await plaid().accountsGet({ access_token });
    await upsertAccounts(db, itemId, it.institution_name, accts.data.accounts);

    // A retirement-only login may not have Transactions; its balances above are all we need.
    if (!accts.data.item.products?.includes(Products.Transactions)) {
      await db.query(`update plaid_items set last_synced_at = now(), status = 'ok', error = null where item_id = $1`, [itemId]);
      return { added: 0, modified: 0, removed: 0 };
    }

    let cursor = it.cursor ?? undefined;
    const added: PlaidTx[] = [], modified: PlaidTx[] = [], removed: string[] = [];
    for (let guard = 0; guard < 100; guard++) {
      const { data } = await plaid().transactionsSync({ access_token, cursor, count: 500 });
      added.push(...data.added);
      modified.push(...data.modified);
      removed.push(...data.removed.map((r) => r.transaction_id));
      cursor = data.next_cursor;
      if (!data.has_more) break;
    }

    const categories = await getState<Category[]>(db, 'categories');
    const rules = await getState<Rule[]>(db, 'rules');
    const accounts = await listAccounts(db);

    await db.tx(async (q) => {
      for (const p of added) {
        const base: Transaction = {
          id: p.transaction_id, date: p.date, accountId: p.account_id,
          rawName: p.original_description ?? p.name, name: p.merchant_name ?? p.name,
          amount: -p.amount, pending: p.pending, categoryId: guessCategory(p, categories),
          ...(isTransfer(p) ? { transfer: true } : {}),
        };
        const t = applyRules(base, rules, accounts);
        const { id, date, accountId, rawName, amount, pending, ...data } = t;
        await q.query(
          `insert into transactions (id, account_id, date, raw_name, merchant_name, amount, pending, plaid_category, data)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (id) do nothing`,
          [id, accountId, date, rawName, p.merchant_name ?? null, amount, !!pending, p.personal_finance_category?.detailed ?? null, JSON.stringify(data)]);
      }
      // Bank-side changes (pending -> posted, amount fixes) update the facts but keep your edits.
      for (const p of modified) {
        await q.query(
          `update transactions set date = $2, raw_name = $3, merchant_name = $4, amount = $5, pending = $6, updated_at = now() where id = $1`,
          [p.transaction_id, p.date, p.original_description ?? p.name, p.merchant_name ?? null, -p.amount, p.pending]);
      }
      for (const id of removed) await q.query('update transactions set removed = true, updated_at = now() where id = $1', [id]);
      await q.query(`update plaid_items set cursor = $2, last_synced_at = now(), status = 'ok', error = null where item_id = $1`, [itemId, cursor]);
    });
    return { added: added.length, modified: modified.length, removed: removed.length };
  } catch (e: unknown) {
    const code = (e as { response?: { data?: { error_code?: string } } }).response?.data?.error_code ?? 'SYNC_FAILED';
    await db.query('update plaid_items set status = $2, error = $3 where item_id = $1',
      [itemId, code === 'ITEM_LOGIN_REQUIRED' ? 'reauth' : 'error', code]);
    throw new Error(code);
  }
}

export async function removeItem(db: Db, itemId: string) {
  const [it] = await db.query<{ access_token_enc: string }>('select access_token_enc from plaid_items where item_id = $1', [itemId]);
  if (!it) return;
  try { await plaid().itemRemove({ access_token: decrypt(it.access_token_enc) }); } catch { /* already gone at Plaid */ }
  await db.query('delete from plaid_items where item_id = $1', [itemId]);
}

export async function listAccounts(db: Db): Promise<Account[]> {
  const rows = await db.query<{ id: string; institution: string; name: string; mask: string | null; type: AccountType; balance: number | null; is_parent: boolean; color: string | null }>(
    'select id, institution, name, mask, type, balance, is_parent, color from accounts order by institution, name');
  return rows.map((r) => ({
    id: r.id, institution: r.institution, name: r.name, mask: r.mask ?? '', type: r.type,
    balance: r.balance ?? 0, color: r.color ?? '#C9C1D3', ...(r.is_parent ? { isParent: true } : {}),
  }));
}
