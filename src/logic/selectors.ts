import { taxesIn } from './taxes';
import type { Account, Category, Transaction, VaultData } from '../types';
import { addDays, inWindow, iso, parse, periodWindow, previousWindow } from './dates';

export type Range = [Date, Date];

export function isParent(t: Transaction, accounts: Account[]): boolean {
  return !!accounts.find((a) => a.id === t.accountId)?.isParent;
}

/** Transactions that never count: transfers, reimbursements, hidden. */
export function counts(t: Transaction): boolean {
  return !t.transfer && !t.reimbursement && !t.hidden;
}

/** Signed spend for an expense row: your share if split; refunds (positive) reduce spending. */
export function spendOf(t: Transaction): number {
  if (t.amount < 0) return t.splitShare != null ? t.splitShare : -t.amount;
  return -t.amount;
}

export function catKind(t: Transaction, cats: Category[]): Category['kind'] | null {
  const c = cats.find((x) => x.id === t.categoryId);
  if (c) return c.kind;
  return t.amount < 0 ? 'expense' : null;
}

export function monthRange(on: Date): Range {
  return [new Date(on.getFullYear(), on.getMonth(), 1), new Date(on.getFullYear(), on.getMonth() + 1, 1)];
}
export function yearRange(on: Date): Range {
  return [new Date(on.getFullYear(), 0, 1), new Date(on.getFullYear() + 1, 0, 1)];
}

/** Spending rows in a range. Parents' card only when asked. */
export function spendingRows(d: VaultData, r: Range, includeParents: boolean): Transaction[] {
  return d.transactions.filter(
    (t) =>
      counts(t) &&
      inWindow(t.date, r) &&
      catKind(t, d.categories) === 'expense' &&
      (includeParents || !isParent(t, d.accounts)),
  );
}

export function incomeRows(d: VaultData, r: Range): Transaction[] {
  return d.transactions.filter((t) => counts(t) && inWindow(t.date, r) && t.amount > 0 && catKind(t, d.categories) === 'income');
}

export function savingRows(d: VaultData, r: Range): Transaction[] {
  return d.transactions.filter((t) => counts(t) && inWindow(t.date, r) && catKind(t, d.categories) === 'saving');
}

export function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

export interface CatTotal {
  cat: Category;
  total: number;
  count: number;
}

const UNCAT: Category = { id: '__none', name: 'Uncategorized', kind: 'expense', group: 'Other', color: '#C9C1D3', amount: null, period: 'monthly', rollover: false, isBucket: false };

export function byCategory(rows: Transaction[], cats: Category[], value: (t: Transaction) => number): CatTotal[] {
  const m = new Map<string, CatTotal>();
  for (const t of rows) {
    const cat = cats.find((c) => c.id === t.categoryId) ?? UNCAT;
    const e = m.get(cat.id) ?? { cat, total: 0, count: 0 };
    e.total += value(t);
    e.count += 1;
    m.set(cat.id, e);
  }
  return [...m.values()].filter((e) => Math.abs(e.total) > 0.005).sort((a, b) => b.total - a.total);
}

/** Rows that count toward a category's budget. Parents' cards only when you ask for them. */
export function budgetRows(d: VaultData, catId: string, r: Range, includeParents = false): Transaction[] {
  return d.transactions.filter((t) => {
    if (t.categoryId !== catId || !counts(t) || !inWindow(t.date, r)) return false;
    // "Ignore from budget" on a parents' card just meant "it's theirs", so Include parents brings it back.
    if (isParent(t, d.accounts)) return includeParents;
    return !t.ignoreBudget;
  });
}

export interface BudgetProgress {
  cat: Category;
  window: Range;
  spent: number;
  limit: number;
  carry: number;
  left: number;
  pct: number;
}

export function budgetProgress(d: VaultData, cat: Category, on: Date, includeParents = false): BudgetProgress {
  const window = periodWindow(cat.period, on, cat.periodStart) as Range;
  const spent = sum(budgetRows(d, cat.id, window, includeParents).map(spendOf));
  let carry = 0;
  if (cat.rollover && cat.amount) {
    const prev = previousWindow(cat.period, on, cat.periodStart) as Range;
    carry = cat.amount - sum(budgetRows(d, cat.id, prev, includeParents).map(spendOf));
  }
  const limit = (cat.amount ?? 0) + carry;
  return { cat, window, spent, limit, carry, left: limit - spent, pct: limit > 0 ? spent / limit : 0 };
}

export interface BucketProgress {
  cat: Category;
  spent: number;
  goal: number;
  left: number;
  monthly: number;
  pct: number;
  /** Where you'd expect to be by now if spending evenly across the year. */
  pace: number;
}

export function bucketProgress(d: VaultData, cat: Category, on: Date): BucketProgress {
  const r = yearRange(on);
  const spent = sum(budgetRows(d, cat.id, r).map(spendOf));
  const goal = cat.amount ?? 0;
  const dayOfYear = (on.getTime() - r[0].getTime()) / (r[1].getTime() - r[0].getTime());
  return { cat, spent, goal, left: goal - spent, monthly: goal / 12, pct: goal ? spent / goal : 0, pace: dayOfYear };
}

export interface CashFlow {
  /** Income per source; paychecks include their estimated taxes. */
  income: CatTotal[];
  taxes: number;
  saving: number;
  spending: CatTotal[];
  parents: CatTotal[];
  totalIncome: number;
  totalSpend: number;
  totalParents: number;
  leftOver: number;
}

export function cashFlow(d: VaultData, r: Range, includeParents: boolean): CashFlow {
  const inRows = incomeRows(d, r);
  const est = taxesIn(d, r);
  const taxes = est.taxes;
  const income = byCategory(inRows, d.categories, (t) => t.amount).map((x) => ({ ...x, total: x.total + (est.byCat[x.cat.id] ?? 0) }));
  const saving = sum(savingRows(d, r).map((t) => -t.amount));
  const own = spendingRows(d, r, false);
  const spending = byCategory(own, d.categories, spendOf);
  const parentRows = includeParents ? spendingRows(d, r, true).filter((t) => isParent(t, d.accounts)) : [];
  const parents = byCategory(parentRows, d.categories, spendOf);
  const totalIncome = sum(income.map((x) => x.total)) - taxes;
  const totalSpend = sum(spending.map((x) => x.total));
  const totalParents = sum(parents.map((x) => x.total));
  return { income, taxes, saving, spending, parents, totalIncome, totalSpend, totalParents, leftOver: totalIncome - saving - totalSpend };
}

/** Daily cumulative spend for the current vs previous month (dashboard sparkline). */
export function lastNDays(n: number, end: Date): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(iso(addDays(end, -i)));
  return out;
}

export function accountOf(d: VaultData, t: Transaction): Account | undefined {
  return d.accounts.find((a) => a.id === t.accountId);
}

export function sortByDateDesc(a: Transaction, b: Transaction): number {
  return parse(b.date).getTime() - parse(a.date).getTime();
}
