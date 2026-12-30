import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Account, Category, Rule, Transaction, VaultData, Prefs } from './types';
import { fetchVault, resetDemo, saveDemo, saveRemote, syncAll } from './api';
import type { PlaidItem } from './api';
import { applyRules } from './logic/rules';

type Action =
  | { type: 'updateTx'; id: string; patch: Partial<Transaction> }
  | { type: 'addTx'; tx: Transaction; account?: Account }
  | { type: 'removeTx'; id: string }
  | { type: 'setPrefs'; patch: Partial<Prefs> }
  | { type: 'saveCategory'; cat: Category }
  | { type: 'deleteCategory'; id: string }
  | { type: 'saveRule'; rule: Rule }
  | { type: 'deleteRule'; id: string }
  | { type: 'moveRule'; id: string; dir: -1 | 1 }
  | { type: 'applyRules' }
  | { type: 'updateAccount'; id: string; patch: Partial<Account> }
  | { type: 'replace'; data: VaultData }
  | { type: 'reset' };

/** Fields that, once edited by hand, rules should leave alone. */
const LOCKABLE = ['name', 'categoryId', 'splitShare', 'splitWith', 'ignoreBudget', 'reimbursement', 'transfer', 'hidden', 'note', 'tags'];

function reducer(s: VaultData, a: Action): VaultData {
  switch (a.type) {
    case 'updateTx':
      return {
        ...s,
        transactions: s.transactions.map((t) => {
          if (t.id !== a.id) return t;
          const locked = new Set(t.locked ?? []);
          for (const k of Object.keys(a.patch)) if (LOCKABLE.includes(k)) locked.add(k);
          return { ...t, ...a.patch, locked: [...locked] };
        }),
      };
    case 'addTx': {
      const accounts = a.account && !s.accounts.some((x) => x.id === a.account!.id) ? [...s.accounts, a.account] : s.accounts;
      const transactions = [a.tx, ...s.transactions].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
      return { ...s, accounts, transactions };
    }
    case 'removeTx':
      return { ...s, transactions: s.transactions.filter((t) => t.id !== a.id || !t.manual) };
    case 'saveCategory': {
      const exists = s.categories.some((c) => c.id === a.cat.id);
      return { ...s, categories: exists ? s.categories.map((c) => (c.id === a.cat.id ? a.cat : c)) : [...s.categories, a.cat] };
    }
    case 'deleteCategory':
      return {
        ...s,
        categories: s.categories.filter((c) => c.id !== a.id),
        transactions: s.transactions.map((t) => (t.categoryId === a.id ? { ...t, categoryId: null } : t)),
      };
    case 'saveRule': {
      const exists = s.rules.some((r) => r.id === a.rule.id);
      return { ...s, rules: exists ? s.rules.map((r) => (r.id === a.rule.id ? a.rule : r)) : [...s.rules, a.rule] };
    }
    case 'deleteRule':
      return { ...s, rules: s.rules.filter((r) => r.id !== a.id) };
    case 'moveRule': {
      const i = s.rules.findIndex((r) => r.id === a.id);
      const j = i + a.dir;
      if (i < 0 || j < 0 || j >= s.rules.length) return s;
      const rules = [...s.rules];
      [rules[i], rules[j]] = [rules[j], rules[i]];
      return { ...s, rules };
    }
    case 'applyRules':
      return { ...s, transactions: s.transactions.map((t) => applyRules(t, s.rules, s.accounts)) };
    case 'updateAccount':
      return { ...s, accounts: s.accounts.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) };
    case 'replace':
      return a.data;
    case 'setPrefs':
      return { ...s, prefs: { ...s.prefs, ...a.patch } };
    case 'reset':
      return resetDemo();
  }
}

export interface Remote {
  items: PlaidItem[];
  plaidConfigured: boolean;
  plaidEnv: string;
  syncing: boolean;
  saveError: string | null;
  /** Pull new transactions from every bank, then reload. */
  sync: () => Promise<void>;
  /** Reload everything from the server (after linking a bank, say). */
  refresh: () => Promise<void>;
}

const Ctx = createContext<{ data: VaultData; dispatch: (a: Action) => void; remote: Remote | null } | null>(null);

export interface Initial { data: VaultData; items?: PlaidItem[]; plaidConfigured?: boolean; plaidEnv?: string }

export function VaultProvider({ children, initial, mode }: { children: ReactNode; initial: Initial; mode: 'demo' | 'remote' }) {
  const [data, dispatch] = useReducer(reducer, initial.data);
  const [items, setItems] = useState(initial.items ?? []);
  const [plaid, setPlaid] = useState({ configured: !!initial.plaidConfigured, env: initial.plaidEnv ?? 'sandbox' });
  const [syncing, setSyncing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const last = useRef(initial.data);
  const replacing = useRef(false);

  useEffect(() => {
    const prev = last.current;
    last.current = data;
    if (prev === data) return;
    if (mode === 'demo') { saveDemo(data); return; }
    if (replacing.current) { replacing.current = false; return; }
    saveRemote(prev, data).then(() => setSaveError(null), (e: Error) => setSaveError(e.message));
  }, [data, mode]);

  const refresh = useCallback(async () => {
    const v = await fetchVault();
    replacing.current = true;
    dispatch({ type: 'replace', data: v.data });
    setItems(v.items);
    setPlaid({ configured: v.plaidConfigured, env: v.plaidEnv });
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try { await syncAll(); await refresh(); } finally { setSyncing(false); }
  }, [refresh]);

  const remote: Remote | null = mode === 'remote'
    ? { items, plaidConfigured: plaid.configured, plaidEnv: plaid.env, syncing, saveError, sync, refresh }
    : null;
  return <Ctx.Provider value={{ data, dispatch, remote }}>{children}</Ctx.Provider>;
}

export function useVault() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useVault outside VaultProvider');
  return v;
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
