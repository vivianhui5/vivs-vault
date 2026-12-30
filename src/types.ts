// Core data model. These shapes are what the future backend (Plaid + database)
// will read and write, so keep them stable.

export type AccountType = 'checking' | 'savings' | 'credit' | 'investment';

export interface Account {
  id: string;
  institution: string;
  name: string;
  mask: string; // last 4 digits
  type: AccountType;
  balance: number;
  /** A card that belongs to a parent: charges are tracked but kept out of budgets. */
  isParent?: boolean;
  color: string;
}

/** income = money in, expense = money out you budget, saving = money moved to investments. */
export type CategoryKind = 'income' | 'expense' | 'saving';
export type Period = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  group: string;
  color: string;
  /** Lucide icon name, e.g. "coffee" or "plane". */
  icon?: string;
  /** Income only: a paycheck that lands after tax. Taxes on it are estimated on the Income tab. */
  paycheck?: boolean;
  /** Spending limit per period (expense) or expected amount per period (income). */
  amount: number | null;
  period: Period;
  /** Anchor date for weekly / biweekly periods, e.g. a payday (YYYY-MM-DD). */
  periodStart?: string;
  rollover: boolean;
  /** Long-term yearly categories (Travel, Concerts…) shown on the Buckets screen. */
  isBucket: boolean;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  accountId: string;
  /** Description exactly as the bank sent it. */
  rawName: string;
  /** Display name (after renames). */
  name: string;
  /** Negative = money out, positive = money in. */
  amount: number;
  categoryId: string | null;
  /** Your share when you paid for others. Only this counts toward spending and budgets. */
  splitShare?: number;
  /** Set when split evenly: how many people, including you. */
  splitWith?: number;
  ignoreBudget?: boolean;
  reimbursement?: boolean;
  transfer?: boolean;
  hidden?: boolean;
  pending?: boolean;
  /** Added by hand (cash, Venmo balance…), not synced from a bank. Only these can be deleted. */
  manual?: boolean;
  note?: string;
  tags?: string[];
  /** Fields you edited by hand. Rules never overwrite these. */
  locked?: string[];
}

export type ConditionField = 'description' | 'name' | 'amount' | 'account' | 'direction';
export type ConditionOp = 'contains' | 'is' | 'over' | 'under';

export interface Condition {
  field: ConditionField;
  op: ConditionOp;
  value: string;
}

export type ActionType =
  | 'rename'
  | 'setCategory'
  | 'split'
  | 'ignoreBudget'
  | 'reimbursement'
  | 'transfer'
  | 'addTag'
  | 'addNote'
  | 'hide';

export interface RuleAction {
  type: ActionType;
  value?: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  conditions: Condition[];
  actions: RuleAction[];
}

/** Small settings saved with your data, so they follow you to every device. */
export interface Prefs {
  /** Recurring charges you marked "not a subscription" (by merchant key). */
  hiddenRecurring?: string[];
  /** Recurring charges you marked cancelled: merchant key → date of the last charge then. A newer charge brings it back. */
  cancelledRecurring?: Record<string, string>;
  /** A billing schedule you set yourself (merchant key → "yearly", "monthly"…), used instead of the guess. */
  recurringFreq?: Record<string, string>;
}

export interface VaultData {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  rules: Rule[];
  prefs?: Prefs;
}
