import { useState } from 'react';
import { CatIcon } from '../components/CatIcon';
import { useVault } from '../store';
import { useIncludeParents } from '../hooks/useIncludeParents';
import { monthName, today } from '../logic/dates';
import { byCategory, isParent, monthRange, spendOf, spendingRows, sum, yearRange } from '../logic/selectors';
import { money, pct } from '../logic/format';
import { Bar, Check, PageHead, Section, Segmented, Stat } from '../components/ui';
import { Pie } from '../components/Pie';
import { TxTable } from '../components/TxTable';
import { CategoryPicker } from '../components/CategoryPicker';
import type { Category } from '../types';

// The filter's "show everything" choice, listed first in the category dropdown.
const ALL: Category = { id: '__all', name: 'All categories', kind: 'expense', group: 'Show', color: 'transparent', amount: null, period: 'monthly', rollover: false, isBucket: false };

export function Spending() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const [withParents, setWithParents] = useIncludeParents();
  const [view, setView] = useState<'pie' | 'bars'>('pie');
  // '__all' = every category, null = Uncategorized, otherwise one category's id.
  const [cat, setCat] = useState<string | null>('__all');
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const allRows = spendingRows(data, range, withParents);
  const allTotal = sum(allRows.map(spendOf));
  const known = (id: string | null) => !!id && data.categories.some((c) => c.id === id);
  const picked = cat === '__all' ? null : data.categories.find((c) => c.id === cat) ?? null;
  const filtering = cat !== '__all';
  const rows = !filtering ? allRows : allRows.filter((t) => (cat === null ? !known(t.categoryId) : t.categoryId === cat));
  const by = byCategory(rows, data.categories, spendOf);
  const total = sum(by.map((b) => b.total));
  const parentTotal = sum(rows.filter((t) => isParent(t, data.accounts)).map(spendOf));
  const expenseCats = data.categories.filter((c) => c.kind === 'expense');
  const days = span === 'month' ? now.getDate() : Math.ceil((now.getTime() - range[0].getTime()) / 86400000) + 1;
  const max = Math.max(1, ...by.map((b) => b.total));

  return (
    <>
      <PageHead title="Spending" right={<>
        <div className="filter-cat"><CategoryPicker categories={[ALL, ...expenseCats]} value={cat} onChange={setCat} /></div>
        <Check checked={withParents} onChange={setWithParents} label="Include parents" />
        <Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
      </>} />
      <div className="stats">
        <Stat label={span === 'month' ? monthName(now) : String(now.getFullYear())} value={money(total)} sub={`${money(total / days)} / day`} />
        {filtering
          ? <Stat label="Share of spending" value={pct(allTotal ? total / allTotal : 0)} sub={`of ${money(allTotal)} in total`} />
          : <Stat label="Top category" value={by[0]?.cat.name ?? '—'} sub={by[0] ? money(by[0].total) : undefined} />}
        <Stat label="Parents" value={money(parentTotal)} sub={withParents ? 'included' : 'not included'} />
      </div>
      {!filtering && <Section title="By category" right={<Segmented value={view} onChange={setView} options={[{ value: 'pie', label: 'Pie' }, { value: 'bars', label: 'Bars' }]} />}>
        <div className={view === 'pie' ? 'pie-wrap' : ''}>
          {view === 'pie' && <Pie slices={by.map((b) => ({ id: b.cat.id, label: b.cat.name, value: b.total, color: b.cat.color }))} size={260} center={{ label: 'Total', value: money(total) }} />}
          <table className="plain cat-table">
            <tbody>
              {by.map((b) => (
                <tr key={b.cat.id} className="click" onClick={() => setCat(b.cat.id === '__none' ? null : b.cat.id)} title={`Show only ${b.cat.name}`}>
                  <td><CatIcon icon={b.cat.icon} color={b.cat.color} />{b.cat.name}</td>
                  {view === 'bars' && <td className="bar-cell"><Bar pct={b.total / max} color={b.cat.color} /></td>}
                  <td className="num right">{money(b.total)}</td>
                  <td className="num right muted">{pct(total ? b.total / total : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>}
      <Section
        title={filtering ? `${picked?.name ?? 'Uncategorized'} · ${rows.length} transaction${rows.length === 1 ? '' : 's'}` : 'All spending'}
        right={filtering ? <button className="btn ghost small" onClick={() => setCat('__all')}>Show all categories</button> : undefined}
      >
        {rows.length ? <TxTable rows={rows.slice(0, 200)} /> : <p className="muted">No spending here this {span}.</p>}
      </Section>
    </>
  );
}
