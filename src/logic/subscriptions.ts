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

export const FREQ_OPTIONS: Freq[] = FREQS.map((f) => f.freq);

/** Use a schedule you picked instead of the guessed one: next charge, totals and "stopped" follow it. */
export function withFreq(r: Recurring, freq: Freq, now = today()): Recurring {
  const f = FREQS.find((x) => x.freq === freq);
  if (!f || freq === r.freq) return r;
  const lastDate = parse(r.last);
  const months = MONTHS[f.freq];
  const next = months ? addMonths(lastDate, months) : addDays(lastDate, Math.round(f.days));
  const overdue = (now.getTime() - next.getTime()) / DAY;
  return { ...r, freq, monthly: (r.amount * f.perYear) / 12, yearly: r.amount * f.perYear, next: iso(next), stopped: overdue > Math.max(7, f.slack * 2) };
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

// Card processors that start many bank descriptions; the merchant is the word after them.
const PROCESSORS = new Set(['sq', 'tst', 'aplpay', 'sp', 'dd', 'pp', 'paypal', 'purchase', 'pos', 'debit', 'ach', 'recurring', 'the']);

/** The merchant word from the bank's own description: "CVSExtraCare 800746..." → "cvsextracare". */
export function rawKey(t: Transaction): string {
  const words = t.rawName.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const w = words.find((x) => !PROCESSORS.has(x)) ?? '';
  return w.length >= 3 ? w : '';
}

/** You marked it yourself: tagged #subscription, or put in your Subscriptions category. */
let subCats = new Set<string>(['subscriptions']);
const marked = (t: Transaction) =>
  (t.tags ?? []).some((g) => /^subscriptions?$/i.test(g)) || (!!t.categoryId && subCats.has(t.categoryId));

function detect(key: string, list: Transaction[], now: Date, name?: string): Recurring | null {
  if (list.length < 2) return null;
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  // Several charges on one day (e.g. a refund and re-charge) count once.
  const byDay = sorted.filter((t, i) => i === 0 || t.date !== sorted[i - 1].date);
  const gaps = byDay.slice(1).map((t, i) => (parse(t.date).getTime() - parse(byDay[i].date).getTime()) / DAY);
  if (!gaps.length) return null;
  const gap = median(gaps);
  const f = FREQS.find((x) => Math.abs(gap - x.days) <= x.slack);
  if (!f || byDay.length < f.min) return null;
  // Most gaps must fit the schedule, so a merchant you visit often (coffee) isn't flagged.
  const regular = gaps.filter((g) => Math.abs(g - f.days) <= f.slack).length / gaps.length;
  if (regular < 0.75) return null;
  // And the price must be steady (the last few charges within 20%, or $3).
  const recent = byDay.slice(-4).map(spendOf);
  const mid = median(recent);
  if (!recent.every((a) => Math.abs(a - mid) <= Math.max(3, mid * 0.2))) return null;

  const latest = byDay[byDay.length - 1];
  const amount = spendOf(latest);
  const lastDate = parse(latest.date);
  const months = MONTHS[f.freq];
  const next = months ? addMonths(lastDate, months) : addDays(lastDate, Math.round(f.days));
  const overdue = (now.getTime() - next.getTime()) / DAY;
  const categoryId = latest.categoryId;
  return {
    key,
    name: name ?? (latest.name || latest.rawName),
    categoryId,
    accountId: latest.accountId,
    freq: f.freq,
    amount,
    monthly: (amount * f.perYear) / 12,
    yearly: amount * f.perYear,
    last: latest.date,
    next: iso(next),
    stopped: overdue > Math.max(7, f.slack * 2),
    isSubscription: categoryId === 'subscriptions' || amount <= 100 || list.some(marked),
    txIds: list.map((t) => t.id),
  };
}

export function findRecurring(txs: Transaction[], cats: Category[], accounts: Account[], now = today()): Recurring[] {
  const parentAccts = new Set(accounts.filter((a) => a.isParent).map((a) => a.id));
  subCats = new Set(['subscriptions', ...cats.filter((c) => /^subscriptions?$/i.test(c.name.trim())).map((c) => c.id)]);
  const eligible = txs.filter((t) => t.amount < 0 && !t.pending && counts(t) && !parentAccts.has(t.accountId) && catKind(t, cats) === 'expense');

  // First by the merchant name.
  const groups = new Map<string, Transaction[]>();
  for (const t of eligible) {
    const k = merchantKey(t);
    if (k) groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Recurring[] = [];
  for (const [key, list] of groups) {
    const r = detect(key, list, now);
    if (r) out.push(r);
  }

  // Then by the bank's own description, for charges the bank gave a store's general name
  // (e.g. a $5 CVS ExtraCare membership listed as "CVS Pharmacy" among regular CVS purchases).
  // A name group that looks stopped may just have been renamed by the bank, so its charges stay in play.
  const found = new Set(out.filter((r) => !r.stopped).flatMap((r) => r.txIds));
  const raw = new Map<string, Transaction[]>();
  for (const t of eligible) {
    if (found.has(t.id)) continue;
    const k = rawKey(t);
    if (k) raw.set(k, [...(raw.get(k) ?? []), t]);
  }
  for (const [k, list] of raw) {
    const word = list[list.length - 1].rawName.split(/[\s\d]/).find((w) => w.toLowerCase().replace(/[^a-z]/g, '') === k) ?? k;
    const r = detect(`raw:${k}`, list, now, word);
    if (!r) continue;
    // It replaces any name group it overlaps with (that one was only part of the story).
    const ids = new Set(r.txIds);
    for (let i = out.length - 1; i >= 0; i--) if (out[i].txIds.some((id) => ids.has(id))) out.splice(i, 1);
    out.push(r);
  }
  // Last, anything you marked as a subscription that the pattern check didn't pick up
  // (only one charge so far, or an uneven schedule). These assume monthly unless the dates say otherwise.
  const taken = new Set(out.flatMap((r) => r.txIds));
  const mine = new Map<string, Transaction[]>();
  for (const t of eligible) {
    if (taken.has(t.id) || !marked(t)) continue;
    const k = merchantKey(t) || rawKey(t);
    if (k) mine.set(k, [...(mine.get(k) ?? []), t]);
  }
  for (const [k, list] of mine) out.push(detect(`tag:${k}`, list, now) ?? assumeMonthly(`tag:${k}`, list, now));
  return out.sort((a, b) => a.next.localeCompare(b.next));
}

function assumeMonthly(key: string, list: Transaction[], now: Date): Recurring {
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1];
  const amount = spendOf(latest);
  const next = addMonths(parse(latest.date), 1);
  return {
    key,
    name: latest.name || latest.rawName,
    categoryId: latest.categoryId,
    accountId: latest.accountId,
    freq: 'monthly',
    amount,
    monthly: amount,
    yearly: amount * 12,
    last: latest.date,
    next: iso(next),
    // Two missed months with nothing new: probably cancelled.
    stopped: (now.getTime() - next.getTime()) / DAY > 35,
    isSubscription: true,
    txIds: list.map((t) => t.id),
  };
}
