import type { Transaction, VaultData } from '../types';
import type { Range } from './selectors';
import { incomeRows, sum, yearRange } from './selectors';
import { today } from './dates';

/**
 * Paychecks land after tax, so taxes are estimated by working backward from
 * take-home pay: find the gross pay whose federal + FICA + Massachusetts
 * taxes and pre-tax deductions leave exactly what was deposited.
 * 2026 figures; an estimate, not tax advice.
 */

export type Filing = 'single' | 'mfj';

export interface TaxSettings {
  filing: Filing;
  /** Pre-tax 401(k) / 403(b) per year. Lowers federal tax, not FICA or MA. */
  retirement: number;
  /** Other pre-tax deductions per year (health, dental, HSA, commuter). Lowers all of them. */
  otherPretax: number;
}

export const DEFAULT_TAX: TaxSettings = { filing: 'single', retirement: 6000, otherPretax: 0 };
const KEY = 'vivs-vault:taxes';

export function loadTax(): TaxSettings {
  try { return { ...DEFAULT_TAX, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_TAX; }
}
export function saveTax(s: TaxSettings) { localStorage.setItem(KEY, JSON.stringify(s)); }

const FED: Record<Filing, { std: number; brackets: [number, number][] }> = {
  single: { std: 16100, brackets: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]] },
  mfj: { std: 32200, brackets: [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]] },
};
const SS_RATE = 0.062, SS_BASE = 184500;
const MED_RATE = 0.0145, MED_EXTRA = 0.009;
const MED_EXTRA_OVER: Record<Filing, number> = { single: 200000, mfj: 250000 };
const MA_RATE = 0.05, MA_SURTAX = 0.04, MA_SURTAX_OVER = 1083150;
const MA_EXEMPT: Record<Filing, number> = { single: 4400, mfj: 8800 };
const MA_FICA_DEDUCTION_CAP = 2000;

export interface TaxBreakdown {
  gross: number;
  retirement: number;
  otherPretax: number;
  federal: number;
  socialSecurity: number;
  medicare: number;
  state: number;
  total: number;
  takeHome: number;
}

function bracketTax(income: number, brackets: [number, number][]): number {
  let tax = 0, lo = 0;
  for (const [hi, rate] of brackets) {
    if (income <= lo) break;
    tax += (Math.min(income, hi) - lo) * rate;
    lo = hi;
  }
  return tax;
}

export function taxesOnGross(gross: number, s: TaxSettings): TaxBreakdown {
  const retirement = Math.min(s.retirement, gross);
  const otherPretax = Math.min(s.otherPretax, gross - retirement);
  const ficaWages = Math.max(0, gross - otherPretax);
  const socialSecurity = Math.min(ficaWages, SS_BASE) * SS_RATE;
  const medicare = ficaWages * MED_RATE + Math.max(0, ficaWages - MED_EXTRA_OVER[s.filing]) * MED_EXTRA;
  const fedTaxable = Math.max(0, gross - retirement - otherPretax - FED[s.filing].std);
  const federal = bracketTax(fedTaxable, FED[s.filing].brackets);
  const maTaxable = Math.max(0, gross - otherPretax - Math.min(socialSecurity + medicare, MA_FICA_DEDUCTION_CAP) - MA_EXEMPT[s.filing]);
  const state = maTaxable * MA_RATE + Math.max(0, maTaxable - MA_SURTAX_OVER) * MA_SURTAX;
  const total = federal + socialSecurity + medicare + state;
  return { gross, retirement, otherPretax, federal, socialSecurity, medicare, state, total, takeHome: gross - retirement - otherPretax - total };
}

/** Gross pay that leaves `takeHome` after taxes and deductions (take-home rises with gross, so bisect). */
export function fromTakeHome(takeHome: number, s: TaxSettings): TaxBreakdown {
  if (takeHome <= 0) return taxesOnGross(0, s);
  let lo = takeHome, hi = takeHome * 2 + s.retirement + s.otherPretax + 10000;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (taxesOnGross(mid, s).takeHome < takeHome) lo = mid; else hi = mid;
  }
  return taxesOnGross(hi, s);
}

const isPaycheck = (d: VaultData) => (t: Transaction) => !!d.categories.find((c) => c.id === t.categoryId)?.paycheck;

export interface TaxEstimate extends TaxBreakdown {
  /** Paycheck deposits so far this year. */
  paid: number;
  /** Whole-year figures were scaled down to the part of the year so far. */
  partial: boolean;
  /** Estimated taxes per dollar of take-home. */
  ratePerTakeHome: number;
}

/** Year estimate: annualize this year's paychecks so the brackets apply right, then scale to date. */
export function estimateYear(d: VaultData, on: Date, s: TaxSettings = loadTax()): TaxEstimate {
  const r = yearRange(on);
  const paid = sum(incomeRows(d, r).filter(isPaycheck(d)).map((t) => t.amount));
  const end = Math.min(on.getTime(), r[1].getTime(), today().getTime());
  const frac = Math.min(1, Math.max(1 / 365, (end - r[0].getTime()) / (r[1].getTime() - r[0].getTime())));
  const full = fromTakeHome(paid / frac, s);
  const k = frac;
  const scaled: TaxBreakdown = {
    gross: full.gross * k, retirement: full.retirement * k, otherPretax: full.otherPretax * k,
    federal: full.federal * k, socialSecurity: full.socialSecurity * k, medicare: full.medicare * k,
    state: full.state * k, total: full.total * k, takeHome: paid,
  };
  return { ...scaled, paid, partial: frac < 0.99, ratePerTakeHome: paid > 0 ? scaled.total / paid : 0 };
}

/** Estimated taxes on paychecks that landed in a range (uses that year's effective rate). */
export function taxesIn(d: VaultData, r: Range, s: TaxSettings = loadTax()): { taxes: number; byCat: Record<string, number> } {
  // Ranges can end on the first moment of the next month or year, so step back inside it.
  const on = new Date(Math.min(r[1].getTime() - 1, today().getTime()));
  const rate = estimateYear(d, on, s).ratePerTakeHome;
  const byCat: Record<string, number> = {};
  let taxes = 0;
  for (const t of incomeRows(d, r).filter(isPaycheck(d))) {
    const x = t.amount * rate;
    byCat[t.categoryId ?? ''] = (byCat[t.categoryId ?? ''] ?? 0) + x;
    taxes += x;
  }
  return { taxes, byCat };
}
