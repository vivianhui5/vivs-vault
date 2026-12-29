// Finds subscriptions and other recurring charges by looking for the same merchant
// charging a similar amount on a regular schedule. Nothing to set up: it reads your transactions.
import type { Account, Category, Transaction } from '../types';
import { DAY, addDays, iso, parse, today } from './dates';
import { catKind, counts, spendOf } from './selectors';

export type Freq = 'weekly' | 'every 2 weeks' | 'monthly' | 'every 3 months' | 'yearly';

const FREQS: { freq: Freq; days: number; slack: number; min: number; perYear: number }[] = [
  { freq: 'weekly', days: 7, slack: 2, min: 4, perYear: 52 },
  { freq: 'every 2 weeks', days: 14, slack: 3, min: 3, perYear: 26 },
  { freq: 'monthly', days: 30.4, slack: 5, min: 2, perYear: 12 },
  { freq: 'every 3 months', days: 91, slack: 12, min: 2, perYear: 4 },
  { freq: 'yearly', days: 365, slack: 25, min: 2, perYear: 1 },
];

export interface Recurring {
  key: string;
  name: string;
  categoryId: string | null;
  accountId: string;
  freq: Freq;
  /** Your share of the latest charge. */
  amount: number;
  monthly: number;
  yearly: number;
  last: string;
  next: string;
  /** No charge for a while after it was due: probably cancelled. */
  stopped: boolean;
  /** In the Subscriptions category, or a small regular charge. */
  isSubscription: boolean;
  txIds: string[];
}

/** "SPOTIFY USA 1234" and "Spotify" → "spotify usa". Card numbers and store numbers don't split a merchant. */
export function merchantKey(t: Transaction): string {
  return (t.name || t.rawName).toLowerCase().replace(/[#*]|\d+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Same day of the month, n months later (Jan 31 + 1 month → Feb 28). */
function addMonths(d: Date, n: number): Date {
  const out = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(out.getFullYear(), out.getMonth() + 1, 0).getDate();
  out.setDate(Math.min(d.getDate(), last));
  return out;
}
const MONTHS: Partial<Record<Freq, number>> = { monthly: 1, 'every 3 months': 3, yearly: 12 };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function findRecurring(txs: Transaction[], cats: Category[], accounts: Account[], now = today()): Recurring[] {
  const parentAccts = new Set(accounts.filter((a) => a.isParent).map((a) => a.id));
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.amount >= 0 || t.pending || !counts(t) || parentAccts.has(t.accountId)) continue;
    if (catKind(t, cats) !== 'expense') continue; // not savings moves, not income
    const k = merchantKey(t);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }

  const out: Recurring[] = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    // Several charges on one day (e.g. a refund and re-charge) count once.
    const byDay = sorted.filter((t, i) => i === 0 || t.date !== sorted[i - 1].date);
    const gaps = byDay.slice(1).map((t, i) => (parse(t.date).getTime() - parse(byDay[i].date).getTime()) / DAY);
    if (!gaps.length) continue;
    const gap = median(gaps);
    const f = FREQS.find((x) => Math.abs(gap - x.days) <= x.slack);
    if (!f || byDay.length < f.min) continue;
    // Most gaps must fit the schedule, so a merchant you visit often (coffee) isn't flagged.
    const regular = gaps.filter((g) => Math.abs(g - f.days) <= f.slack).length / gaps.length;
    if (regular < 0.75) continue;
    // And the price must be steady (the last few charges within 20%, or $3).
    const recent = byDay.slice(-4).map(spendOf);
    const mid = median(recent);
    if (!recent.every((a) => Math.abs(a - mid) <= Math.max(3, mid * 0.2))) continue;

    const latest = byDay[byDay.length - 1];
    const amount = spendOf(latest);
    const lastDate = parse(latest.date);
    const months = MONTHS[f.freq];
    const next = months ? addMonths(lastDate, months) : addDays(lastDate, Math.round(f.days));
    const overdue = (now.getTime() - next.getTime()) / DAY;
    const categoryId = latest.categoryId;
    out.push({
      key,
      name: latest.name || latest.rawName,
      categoryId,
      accountId: latest.accountId,
      freq: f.freq,
      amount,
      monthly: (amount * f.perYear) / 12,
      yearly: amount * f.perYear,
      last: latest.date,
      next: iso(next),
      stopped: overdue > Math.max(7, f.slack * 2),
      isSubscription: categoryId === 'subscriptions' || amount <= 100,
      txIds: list.map((t) => t.id),
    });
  }
  return out.sort((a, b) => a.next.localeCompare(b.next));
}
