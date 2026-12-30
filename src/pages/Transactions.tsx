import { useMemo, useState } from 'react';
import type { Transaction, Category } from '../types';
import { useVault } from '../store';
import { PageHead, Empty } from '../components/ui';
import { TxTable } from '../components/TxTable';
import { TransactionDetail } from '../components/TransactionDetail';
import { CategoryPicker } from '../components/CategoryPicker';
import { iso, today } from '../logic/dates';
import { AddTxModal } from '../components/AddTxModal';
import { Plus, SlidersHorizontal } from 'lucide-react';

type TxType = '' | 'spending' | 'income' | 'refund' | 'transfer' | 'split' | 'ignored' | 'hidden';
type DateRange = '' | 'month' | 'last-month' | '3m' | 'year' | 'custom';

const TYPES: [TxType, string][] = [
  ['', 'All types'], ['spending', 'Spending'], ['income', 'Income'], ['refund', 'Refunds & credits'],
  ['transfer', 'Transfers & payments'], ['split', 'Split'], ['ignored', 'Ignored from budget'], ['hidden', 'Hidden'],
];
const DATES: [DateRange, string][] = [
  ['', 'All dates'], ['month', 'This month'], ['last-month', 'Last month'], ['3m', 'Last 3 months'], ['year', 'This year'], ['custom', 'Custom…'],
];

function range(r: DateRange, from: string, to: string): [string, string] | null {
  const d = today(); const y = d.getFullYear(); const m = d.getMonth();
  switch (r) {
    case 'month': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case 'last-month': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    case '3m': return [iso(new Date(y, m - 2, 1)), iso(d)];
    case 'year': return [`${y}-01-01`, `${y}-12-31`];
    case 'custom': return [from || '0000-01-01', to || '9999-12-31'];
    default: return null;
  }
}

function matchesType(t: Transaction, type: TxType, cat?: Category): boolean {
  const income = cat?.kind === 'income';
  switch (type) {
    case 'spending': return t.amount < 0 && !t.transfer;
    case 'income': return income;
    case 'refund': return t.amount > 0 && !t.transfer && !income;
    case 'transfer': return !!t.transfer;
    case 'split': return t.splitShare != null;
    case 'ignored': return !!t.ignoreBudget;
    default: return true;
  }
}

export function Transactions() {
  const { data } = useVault();
  const [q, setQ] = useState('');
  const [acct, setAcct] = useState('');
  const [cat, setCat] = useState<string | null>('__any');
  const [type, setType] = useState<TxType>('');
  const [date, setDate] = useState<DateRange>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [limit, setLimit] = useState(150);
  const [adding, setAdding] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const win = range(date, from, to);
    return data.transactions.filter((t) => {
      if (type === 'hidden' ? !t.hidden : t.hidden) return false;
      const c = data.categories.find((x) => x.id === t.categoryId);
      if (!matchesType(t, type, c)) return false;
      if (win && (t.date < win[0] || t.date > win[1])) return false;
      if (acct && t.accountId !== acct) return false;
      if (cat !== '__any' && t.categoryId !== cat) return false;
      if (s && !`${t.name} ${t.rawName} ${t.note ?? ''} ${(t.tags ?? []).join(' ')}`.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [data, q, acct, cat, type, date, from, to]);

  const filtered = !!(q || acct || cat !== '__any' || type || date);
  const activeCount = [acct, cat !== '__any', type, date].filter(Boolean).length;
  const clear = () => { setQ(''); setAcct(''); setCat('__any'); setType(''); setDate(''); setFrom(''); setTo(''); };
  const tx = data.transactions.find((t) => t.id === sel);

  return (
    <>
      <PageHead title="Transactions" right={<>
        <span className="muted num">{rows.length} shown</span>
        <button className="btn" onClick={() => setAdding(true)}><Plus size={15} /> Add transaction</button>
      </>} />
      {adding && <AddTxModal onClose={() => setAdding(false)} onAdded={(id) => { clear(); setSel(id); }} />}
      <div className="tx-searchrow">
        <input className="search tx-search" placeholder="Search merchant, note or #tag" value={q} onChange={(e) => { setQ(e.target.value); setLimit(150); }} />
        {/* Phones fold the filters away behind this button. */}
        <button className={`btn filters-btn ${showFilters ? 'on' : ''}`} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
          <SlidersHorizontal size={16} /> Filters{activeCount ? ` · ${activeCount}` : ''}
        </button>
      </div>
      <div className={`toolbar tx-toolbar ${showFilters ? 'open' : ''}`}>
        <div className="filter-cat">
          <CategoryPicker categories={[{ id: '__any', name: 'All categories', kind: 'expense', group: 'Show', color: 'transparent', amount: null, period: 'monthly', rollover: false, isBucket: false }, ...data.categories]} value={cat} onChange={setCat} />
        </div>
        <select aria-label="Date" value={date} onChange={(e) => setDate(e.target.value as DateRange)}>
          {DATES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {date === 'custom' && <>
          <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
        </>}
        <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value as TxType)}>
          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Card" value={acct} onChange={(e) => setAcct(e.target.value)}>
          <option value="">All cards & accounts</option>
          {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.isParent && !a.mask ? a.name : `${a.isParent ? 'Parents' : a.institution} ${a.name.split(' ')[0]}${a.mask ? ` ··${a.mask}` : ''}`}</option>)}
        </select>
        {filtered && <button className="btn ghost" onClick={clear}>Clear</button>}
      </div>
      <div className={`split-view ${tx ? 'open' : ''}`}>
        <div>
          {rows.length ? <TxTable rows={rows.slice(0, limit)} selected={sel} onSelect={setSel} /> : <Empty>Nothing matches these filters.</Empty>}
          {rows.length > limit && <button className="btn ghost wide" onClick={() => setLimit(limit + 300)}>Show more</button>}
        </div>
        {tx && <TransactionDetail key={tx.id} tx={tx} onClose={() => setSel(null)} />}
      </div>
    </>
  );
}
