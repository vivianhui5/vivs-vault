import type { Account, Condition, Rule, RuleAction, Transaction } from '../types';

function matchCondition(c: Condition, tx: Transaction, accounts: Account[]): boolean {
  const v = c.value.trim().toLowerCase();
  switch (c.field) {
    case 'description':
    case 'name': {
      const text = (c.field === 'description' ? tx.rawName : tx.name).toLowerCase();
      if (c.op === 'is') return text === v;
      // "contains" accepts a comma-separated list: any match counts.
      return v.split(',').map((s) => s.trim()).filter(Boolean).some((s) => text.includes(s));
    }
    case 'amount': {
      const n = Math.abs(tx.amount);
      const target = Number(v.replace(/[$,]/g, ''));
      if (Number.isNaN(target)) return false;
      if (c.op === 'over') return n > target;
      if (c.op === 'under') return n < target;
      return Math.abs(n - target) < 0.005;
    }
    case 'account': {
      const acct = accounts.find((a) => a.id === tx.accountId);
      return acct ? acct.id === c.value : false;
    }
    case 'direction':
      return c.value === 'in' ? tx.amount > 0 : tx.amount < 0;
  }
}

export function ruleMatches(rule: Rule, tx: Transaction, accounts: Account[]): boolean {
  if (rule.conditions.length === 0) return false;
  return rule.conditions.every((c) => matchCondition(c, tx, accounts));
}

/** The changes an action makes, keyed by the transaction field it touches. */
function actionPatch(a: RuleAction, tx: Transaction): Partial<Transaction> {
  switch (a.type) {
    case 'rename':
      return a.value ? { name: a.value } : {};
    case 'setCategory':
      return a.value ? { categoryId: a.value } : {};
    case 'split': {
      // value = number of people sharing, including you
      const people = Math.max(1, Number(a.value) || 1);
      return { splitShare: Math.round((Math.abs(tx.amount) / people) * 100) / 100, splitWith: people };
    }
    case 'ignoreBudget':
      return { ignoreBudget: true };
    case 'reimbursement':
      return { reimbursement: true };
    case 'transfer':
      return { transfer: true };
    case 'hide':
      return { hidden: true };
    case 'addTag': {
      if (!a.value) return {};
      const tags = new Set(tx.tags ?? []);
      tags.add(a.value);
      return { tags: [...tags] };
    }
    case 'addNote':
      return a.value ? { note: a.value } : {};
  }
}

/** Runs enabled rules top to bottom. Fields you edited by hand are left alone. */
export function applyRules(tx: Transaction, rules: Rule[], accounts: Account[]): Transaction {
  let out = tx;
  const locked = new Set(tx.locked ?? []);
  for (const rule of rules) {
    if (!rule.enabled || !ruleMatches(rule, out, accounts)) continue;
    for (const action of rule.actions) {
      const patch = actionPatch(action, out);
      const allowed = Object.fromEntries(Object.entries(patch).filter(([k]) => !locked.has(k)));
      out = { ...out, ...allowed };
    }
  }
  return out;
}

export function countMatches(rule: Rule, txs: Transaction[], accounts: Account[]): number {
  return txs.filter((t) => ruleMatches(rule, t, accounts)).length;
}

export const ACTION_LABEL: Record<RuleAction['type'], string> = {
  rename: 'Rename to',
  setCategory: 'Set category',
  split: 'Split between',
  ignoreBudget: 'Ignore from budget',
  reimbursement: 'Mark as reimbursement',
  transfer: 'Mark as transfer',
  addTag: 'Add tag',
  addNote: 'Add note',
  hide: 'Hide',
};

export const ACTION_HAS_VALUE: Record<RuleAction['type'], boolean> = {
  rename: true,
  setCategory: true,
  split: true,
  ignoreBudget: false,
  reimbursement: false,
  transfer: false,
  addTag: true,
  addNote: true,
  hide: false,
};
