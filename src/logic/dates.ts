import type { Period } from '../types';

export const DAY = 86400000;

export function parse(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function iso(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function today(): Date {
  const t = new Date();
  return new Date(t.getFullYear(), t.getMonth(), t.getDate());
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** [start, end) window of the period that contains `on`. */
export function periodWindow(period: Period, on: Date, anchorIso?: string): [Date, Date] {
  if (period === 'monthly') {
    return [new Date(on.getFullYear(), on.getMonth(), 1), new Date(on.getFullYear(), on.getMonth() + 1, 1)];
  }
  if (period === 'yearly') {
    return [new Date(on.getFullYear(), 0, 1), new Date(on.getFullYear() + 1, 0, 1)];
  }
  const len = period === 'weekly' ? 7 : 14;
  // Weekly and every-2-weeks budgets always run Sunday to Saturday: a start date is moved back to its Sunday.
  const picked = anchorIso ? parse(anchorIso) : new Date(2026, 11, 27);
  const anchor = addDays(picked, -picked.getDay());
  const diff = Math.round((on.getTime() - anchor.getTime()) / DAY); // round: days across a clock change aren't exactly 24 h
  const k = Math.floor(diff / len);
  const start = addDays(anchor, k * len);
  return [start, addDays(start, len)];
}

export function previousWindow(period: Period, on: Date, anchorIso?: string): [Date, Date] {
  const [start] = periodWindow(period, on, anchorIso);
  return periodWindow(period, addDays(start, -1), anchorIso);
}

export function inWindow(dateIso: string, [start, end]: [Date, Date]): boolean {
  const t = parse(dateIso).getTime();
  return t >= start.getTime() && t < end.getTime();
}

export function daysLeft([, end]: [Date, Date], on: Date): number {
  return Math.round((end.getTime() - on.getTime()) / DAY);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function shortDate(dateIso: string): string {
  const d = parse(dateIso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function monthName(d: Date): string {
  return FULL[d.getMonth()];
}

export const PERIOD_LABEL: Record<Period, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export const PERIOD_SHORT: Record<Period, string> = {
  weekly: 'per week',
  biweekly: 'per 2 weeks',
  monthly: 'per month',
  yearly: 'per year',
};
