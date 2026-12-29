// Sample data so the app is usable before bank connections exist.
// Generated deterministically for the current year up to today.
import type { Account, Category, Rule, Transaction, VaultData } from '../types';
import { addDays, iso, today } from '../logic/dates';
import { applyRules } from '../logic/rules';

/** Swatches offered when picking a category color: pastel, easy to tell apart. */
export const PALETTE = [
  '#F4A9C8', '#E58BB5', '#F2B8B5', '#FFD6A5', '#F6B48F', '#F7E3A1', '#EAC86A', '#B8E6D3', '#86CFB3',
  '#BFD8C9', '#A9D3F2', '#7FB7E6', '#C9B6F0', '#A68FE0', '#D7C6E8', '#E5D4C0', '#C9C1D3',
];

const accounts: Account[] = [
  { id: 'bofa-chk', institution: 'Bank of America', name: 'Adv Plus Checking', mask: '1180', type: 'checking', balance: 8412.06, color: '#A9D3F2' },
  { id: 'bofa-cc', institution: 'Bank of America', name: 'Cash Rewards', mask: '4412', type: 'credit', balance: -612.3, color: '#A9D3F2' },
  { id: 'c1-savor', institution: 'Capital One', name: 'Savor', mask: '2207', type: 'credit', balance: -1084.77, color: '#B8E6D3' },
  { id: 'c1-360', institution: 'Capital One', name: '360 Savings', mask: '5520', type: 'savings', balance: 3200, color: '#B8E6D3' },
  { id: 'marcus', institution: 'Marcus', name: 'Online Savings', mask: '7710', type: 'savings', balance: 18950.44, color: '#C9B6F0' },
  { id: 'schwab-brk', institution: 'Charles Schwab', name: 'Brokerage', mask: '3391', type: 'investment', balance: 84201.18, color: '#7FB7E6' },
  { id: 'schwab-roth', institution: 'Charles Schwab', name: 'Roth IRA', mask: '6604', type: 'investment', balance: 31877.52, color: '#7FB7E6' },
  { id: 'fid-401k', institution: 'Fidelity', name: '401(k)', mask: '0912', type: 'investment', balance: 46330.1, color: '#86CFB3' },
  { id: 'mom-chase', institution: 'Chase', name: 'Freedom · Parents', mask: '9031', type: 'credit', balance: -530.52, isParent: true, color: '#E58BB5' },
];

function firstFriday(year: number): string {
  let d = new Date(year, 0, 1);
  while (d.getDay() !== 5) d = addDays(d, 1);
  return iso(d);
}

function makeCategories(year: number): Category[] {
  const payday = firstFriday(year);
  const c = (o: Partial<Category> & Pick<Category, 'id' | 'name' | 'kind' | 'group' | 'color'>): Category => ({
    amount: null, period: 'monthly', rollover: false, isBucket: false, ...o,
  });
  return [
    c({ id: 'pay-amazon', name: 'Pay · Amazon', kind: 'income', group: 'Income', icon: 'briefcase', color: '#86CFB3', amount: 4212, paycheck: true, period: 'biweekly', periodStart: payday }),
    c({ id: 'pay-edtech', name: 'Pay · Edtech', kind: 'income', group: 'Income', icon: 'graduation-cap', color: '#B8E6D3', amount: 1256, paycheck: true }),
    c({ id: 'interest', name: 'Interest', kind: 'income', group: 'Income', icon: 'piggy-bank', color: '#A9D3F2', amount: 70 }),
    c({ id: 'cashback', name: 'Cash back & rewards', kind: 'income', group: 'Income', icon: 'gift', color: '#F7E3A1', amount: 30 }),
    c({ id: 'income-other', name: 'Other income', kind: 'income', group: 'Income', icon: 'coins', color: '#C9C1D3' }),
    c({ id: 'investments', name: 'Investments', kind: 'saving', group: 'Saving', icon: 'sprout', color: '#86CFB3' }),
    c({ id: 'groceries', name: 'Groceries', kind: 'expense', group: 'Everyday', icon: 'shopping-basket', color: '#FFD6A5', amount: 280, period: 'biweekly', periodStart: payday, rollover: true }),
    c({ id: 'dining', name: 'Dining', kind: 'expense', group: 'Everyday', icon: 'utensils', color: '#F6B48F', amount: 150, period: 'biweekly', periodStart: payday }),
    c({ id: 'coffee', name: 'Coffee & matcha', kind: 'expense', group: 'Everyday', icon: 'coffee', color: '#E5D4C0', amount: 30, period: 'weekly', periodStart: payday }),
    c({ id: 'health', name: 'Health & wellness', kind: 'expense', group: 'Monthly', icon: 'heart-pulse', color: '#F4A9C8', amount: 90 }),
    c({ id: 'activities', name: 'Activities', kind: 'expense', group: 'Monthly', icon: 'volleyball', color: '#B8E6D3', amount: 150 }),
    c({ id: 'subscriptions', name: 'Subscriptions', kind: 'expense', group: 'Monthly', icon: 'tv', color: '#C9B6F0', amount: 45 }),
    c({ id: 'housing', name: 'Housing', kind: 'expense', group: 'Bills', icon: 'house', color: '#A9D3F2', amount: 1700 }),
    c({ id: 'family', name: 'Family Support', kind: 'expense', group: 'Bills', icon: 'heart-handshake', color: '#D7C6E8', amount: 1111 }),
    c({ id: 'travel', name: 'Travel', kind: 'expense', group: 'Buckets', icon: 'plane', color: '#7FB7E6', amount: 4800, period: 'yearly', isBucket: true }),
    c({ id: 'concerts', name: 'Concerts', kind: 'expense', group: 'Buckets', icon: 'music', color: '#A68FE0', amount: 1200, period: 'yearly', isBucket: true }),
    c({ id: 'shopping', name: 'Shopping', kind: 'expense', group: 'Buckets', icon: 'shopping-bag', color: '#F2B8B5', amount: 3000, period: 'yearly', isBucket: true }),
    c({ id: 'other', name: 'Other', kind: 'expense', group: 'Other', icon: 'sparkles', color: '#C9C1D3' }),
  ];
}

const rules: Rule[] = [
  { id: 'r-parent', name: 'Parents', enabled: true, conditions: [{ field: 'account', op: 'is', value: 'mom-chase' }], actions: [{ type: 'ignoreBudget' }] },
  { id: 'r-bluebottle', name: 'Blue Bottle', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'SQ *BLUE BOTTLE' }], actions: [{ type: 'rename', value: 'Blue Bottle' }, { type: 'setCategory', value: 'coffee' }] },
  { id: 'r-matcha', name: 'Matcha', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'CHA CHA MATCHA' }], actions: [{ type: 'rename', value: 'Cha Cha Matcha' }, { type: 'setCategory', value: 'coffee' }] },
  { id: 'r-amazon', name: 'Amazon', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'AMZN MKTP' }], actions: [{ type: 'rename', value: 'Amazon' }, { type: 'setCategory', value: 'shopping' }] },
  { id: 'r-concerts', name: 'Concert tickets', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'ticketmaster, axs, seatgeek' }], actions: [{ type: 'setCategory', value: 'concerts' }] },
  { id: 'r-travel', name: 'Travel', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'airbnb, united, delta, southwest, hotel' }], actions: [{ type: 'setCategory', value: 'travel' }] },
  { id: 'r-venmo', name: 'Friends paying back', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'venmo from' }, { field: 'direction', op: 'is', value: 'in' }], actions: [{ type: 'reimbursement' }] },
  { id: 'r-cardpay', name: 'Card payments', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'payment thank you, online pmt, electronic payment' }], actions: [{ type: 'transfer' }] },
  { id: 'r-marcus', name: 'Moves to savings', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'transfer to marcus, transfer from bofa' }], actions: [{ type: 'transfer' }] },
  { id: 'r-schwab', name: 'Investing', enabled: true, conditions: [{ field: 'description', op: 'contains', value: 'schwab' }], actions: [{ type: 'setCategory', value: 'investments' }] },
];

// Small deterministic random generator so the sample data is stable between reloads.
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSeed(): VaultData {
  const end = today();
  const year = end.getFullYear();
  const categories = makeCategories(year);
  const rand = rng(year * 7 + 11);
  const between = (a: number, b: number) => Math.round((a + rand() * (b - a)) * 100) / 100;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const txs: Transaction[] = [];
  let n = 0;
  const add = (date: Date, accountId: string, rawName: string, amount: number, categoryId: string | null, name?: string, extra: Partial<Transaction> = {}) => {
    txs.push({ id: `t${++n}`, date: iso(date), accountId, rawName, name: name ?? rawName, amount, categoryId, ...extra });
  };
  const payday = new Date(year, 0, Number(firstFriday(year).slice(8)));

  const trips: Record<string, () => void> = {};
  const on = (m: number, d: number, f: () => void) => { trips[`${m}-${d}`] = f; };
  const splitTrip = (m: number, d: number) => {
    on(m, d, () => add(new Date(year, m, d), 'c1-savor', 'AIRBNB * HMQ2X8 TAHOE', -600, null, 'Airbnb · Tahoe', { splitShare: 150, splitWith: 4, locked: ['splitShare', 'splitWith'], note: 'Split with Priya, Jess, Ankit' }));
    on(m, d + 2, () => add(new Date(year, m, d + 2), 'bofa-chk', 'VENMO FROM PRIYA S', 150, 'travel', 'Venmo from Priya'));
    on(m, d + 4, () => add(new Date(year, m, d + 4), 'bofa-chk', 'VENMO FROM JESS L', 150, 'travel', 'Venmo from Jess'));
  };
  on(2, 6, () => add(new Date(year, 2, 6), 'c1-savor', 'UNITED 0162345 SFO', -412.4, null, 'United Airlines'));
  on(2, 14, () => add(new Date(year, 2, 14), 'c1-savor', 'TICKETMASTER *PHOEBE B', -186, null, 'Ticketmaster'));
  splitTrip(4, 16);
  on(5, 9, () => add(new Date(year, 5, 9), 'c1-savor', 'AXS.COM*TICKETS', -145, null, 'AXS'));
  on(5, 20, () => add(new Date(year, 5, 20), 'mom-chase', 'DELTA AIR 0062 ATL', -388.2, null, 'Delta'));
  on(7, 2, () => add(new Date(year, 7, 2), 'c1-savor', 'DELTA AIR 0067 JFK', -348, null, 'Delta'));
  on(7, 4, () => add(new Date(year, 7, 4), 'c1-savor', 'HOTEL ACE NYC', -520, null, 'Ace Hotel'));
  on(8, 12, () => add(new Date(year, 8, 12), 'c1-savor', 'TICKETMASTER *SZA', -220, null, 'Ticketmaster'));
  on(9, 3, () => add(new Date(year, 9, 3), 'bofa-cc', 'SOUTHWEST 5262 LAX', -240, null, 'Southwest'));
  splitTrip(11, 21);
  on(11, 26, () => add(new Date(year, 11, 26), 'c1-savor', 'TICKETMASTER *LAUFEY', -186, null, 'Ticketmaster'));
  on(11, 27, () => add(new Date(year, 11, 27), 'mom-chase', 'DELTA AIR 0062 ATL', -412.4, null, 'Delta'));

  for (let d = new Date(year, 0, 1); d <= end; d = addDays(d, 1)) {
    const day = d.getDate();
    const diff = Math.round((d.getTime() - payday.getTime()) / 86400000);
    if (diff >= 0 && diff % 14 === 0) add(d, 'bofa-chk', 'AMAZON.COM SERVICES PAYROLL', 4212.55, 'pay-amazon', 'Amazon payroll');
    if (day === 1) {
      add(d, 'bofa-chk', 'EDTECH LEARNING INC DIR DEP', 1256, 'pay-edtech', 'Edtech payroll');
      add(d, 'bofa-chk', 'AVALON APTS RENT', -1700, 'housing', 'Rent');
    }
    if (day === 2) {
      add(d, 'bofa-chk', 'TRANSFER TO MARCUS 7710', -750, null, 'Transfer to Marcus');
      add(d, 'marcus', 'TRANSFER FROM BOFA 1180', 750, null, 'Transfer from BofA');
    }
    if (day === 3) add(d, 'c1-savor', 'SPOTIFY USA', -11.99, 'subscriptions', 'Spotify');
    if (day === 5) add(d, 'bofa-chk', 'ZELLE TO HUI M', -1111, 'family', 'Zelle to Mom');
    if (day === 9) add(d, 'c1-savor', 'NETFLIX.COM', -15.49, 'subscriptions', 'Netflix');
    if (day === 10) add(d, 'c1-savor', 'CLASSPASS*MONTHLY', -49, 'health', 'ClassPass');
    if (day === 14) add(d, 'bofa-cc', 'KINDLE SVCS*UNLIMITED', -11.99, 'subscriptions', 'Kindle Unlimited');
    if (day === 15) add(d, 'marcus', 'INTEREST PAYMENT', between(55, 75), 'interest', 'Marcus interest');
    if (day === 18) add(d, 'c1-savor', 'CASH BACK REDEMPTION', between(22, 52), 'cashback', 'Savor cash back');
    if (day === 20) add(d, 'bofa-chk', 'SCHWAB ROTH IRA CONTRIB', -625, null, 'Schwab Roth IRA');
    if (day === 22) add(d, 'bofa-chk', 'SCHWAB BROKERAGE MONEYLINK', -2000, null, 'Schwab brokerage');
    if (day === 25) {
      const p1 = between(900, 1500);
      add(d, 'bofa-chk', 'CAPITAL ONE ONLINE PMT', -p1, null, 'Payment to Capital One');
      add(d, 'c1-savor', 'PAYMENT THANK YOU', p1, null, 'Payment received');
      const p2 = between(350, 700);
      add(d, 'bofa-chk', 'BA ELECTRONIC PAYMENT', -p2, null, 'Payment to BofA card');
      add(d, 'bofa-cc', 'PAYMENT THANK YOU', p2, null, 'Payment received');
    }
    trips[`${d.getMonth()}-${day}`]?.();

    if (rand() < 0.3) {
      const [raw, nm] = pick([['TRADER JOE S #236', 'Trader Joe’s'], ['WHOLEFDS MKT 10234', 'Whole Foods'], ['SAFEWAY #1490', 'Safeway']]);
      add(d, pick(['bofa-cc', 'c1-savor']), raw, -between(28, 92), 'groceries', nm);
    }
    if (rand() < 0.35) {
      const [raw, nm] = pick([['SWEETGREEN MISSION', 'Sweetgreen'], ['CHIPOTLE 2281', 'Chipotle'], ['TARTINE BAKERY', 'Tartine'], ['DOORDASH*KIN KHAO', 'DoorDash']]);
      add(d, 'c1-savor', raw, -between(12, 46), 'dining', nm);
    }
    if (rand() < 0.5) {
      const [raw, nm] = pick([['SQ *BLUE BOTTLE COFFEE', ''], ['TST* CHA CHA MATCHA', ''], ['STARBUCKS 08812', 'Starbucks']]);
      add(d, 'bofa-cc', raw, -between(4.75, 7.5), nm ? 'coffee' : null, nm || raw);
    }
    if (rand() < 0.1) {
      const [raw, nm, lo, hi] = pick([['SF REC PARK TENNIS', 'Tennis court', 12, 12], ['GREEN APPLE BOOKS', 'Green Apple Books', 16, 38], ['AMC METREON 16', 'AMC', 17, 22]] as const);
      add(d, 'bofa-cc', raw, -between(lo, hi), 'activities', nm);
    }
    if (rand() < 0.04) add(d, 'bofa-cc', 'CVS/PHARMACY #9921', -between(8, 40), 'health', 'CVS');
    if (rand() < 0.06) {
      const [raw, nm, lo, hi] = pick([['AMZN Mktp US*2K4L1', '', 15, 80], ['UNIQLO SF', 'Uniqlo', 30, 90], ['ARITZIA SF', 'Aritzia', 60, 150]] as const);
      add(d, 'c1-savor', raw, -between(lo, hi), nm ? 'shopping' : null, nm || raw);
    }
    if (rand() < 0.05) {
      const [raw, nm] = pick([['USPS PO 0522', 'USPS'], ['CLIPPER TRANSIT', 'Clipper'], ['WALGREENS #3021', 'Walgreens']]);
      add(d, 'bofa-cc', raw, -between(8, 38), 'other', nm);
    }
    if (rand() < 0.06) {
      const [raw, nm, cat] = pick([['CVS/PHARMACY #0193', 'CVS', 'health'], ['UNIQLO ATL', 'Uniqlo', 'shopping'], ['TRADER JOE S #712', 'Trader Joe’s', 'groceries'], ['SEPHORA ATL', 'Sephora', 'shopping']]);
      add(d, 'mom-chase', raw, -between(20, 90), cat, nm);
    }
  }
  for (const t of txs) if (t.date === iso(end)) t.pending = true;

  const ready = txs
    .map((t) => applyRules(t, rules, accounts))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : Number(b.id.slice(1)) - Number(a.id.slice(1))));
  return { accounts, categories, transactions: ready, rules };
}
