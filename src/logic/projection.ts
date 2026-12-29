import type { Account } from '../types';

export interface AccountPlan {
  /** Expected yearly return, e.g. 0.07 */
  rate: number;
  /** Added every month */
  monthly: number;
}

export type Plans = Record<string, AccountPlan>;

export function defaultPlan(a: Account): AccountPlan {
  if (a.type === 'investment') {
    const monthly = a.id === 'schwab-brk' ? 2000 : a.id === 'schwab-roth' ? 625 : a.id === 'fid-401k' ? 500 : 0;
    return { rate: 0.07, monthly };
  }
  if (a.type === 'savings') return { rate: 0.04, monthly: a.id === 'marcus' ? 750 : 0 };
  return { rate: 0, monthly: 0 };
}

export interface YearPoint { year: number; low: number; mid: number; high: number }

/** Year-by-year net worth. Cards stay at today's balance; the parents' card is left out. */
export function project(accounts: Account[], plans: Plans, years: number, spread: number, inflation: number): YearPoint[] {
  const own = accounts.filter((a) => !a.isParent);
  const run = (shift: number) => {
    const bal = own.map((a) => a.balance);
    const out = [bal.reduce((s, b) => s + b, 0)];
    for (let m = 1; m <= years * 12; m++) {
      own.forEach((a, i) => {
        if (a.type === 'credit') return;
        const p = plans[a.id] ?? defaultPlan(a);
        const r = a.type === 'investment' ? p.rate + shift : p.rate;
        bal[i] = bal[i] * (1 + r / 12) + p.monthly;
      });
      if (m % 12 === 0) out.push(bal.reduce((s, b) => s + b, 0) / Math.pow(1 + inflation, m / 12));
    }
    return out;
  };
  const low = run(-spread), mid = run(0), high = run(spread);
  const start = new Date().getFullYear();
  return mid.map((v, i) => ({ year: start + i, low: low[i], mid: v, high: high[i] }));
}

/** Value of one account after `years`, at its own rate. */
export function accountFuture(a: Account, p: AccountPlan, years: number): number {
  let b = a.balance;
  if (a.type === 'credit') return b;
  for (let m = 0; m < years * 12; m++) b = b * (1 + p.rate / 12) + p.monthly;
  return b;
}
