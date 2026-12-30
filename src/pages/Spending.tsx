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
  const [hover, setHover] = useState<string | null>(null);
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const allRows = spendingRows(data, range, withParents);
  const known = (id: string | null) => !!id && data.categories.some((c) => c.id === id);
  const picked = cat === '__all' ? null : data.categories.find((c) => c.id === cat) ?? null;
  const filtering = cat !== '__all';
  // The filter only narrows the list at the bottom; the totals and pie always show everything.
  const rows = !filtering ? allRows : allRows.filter((t) => (cat === null ? !known(t.categoryId) : t.categoryId === cat));
  const by = byCategory(allRows, data.categories, spendOf);
  const total = sum(by.map((b) => b.total));
  const parentTotal = sum(allRows.filter((t) => isParent(t, data.accounts)).map(spendOf));
  const expenseCats = data.categories.filter((c) => c.kind === 'expense');
  const days = span === 'month' ? now.getDate() : Math.ceil((now.getTime() - range[0].getTime()) / 86400000) + 1;
  const max = Math.max(1, ...by.map((b) => b.total));
  const selId = !filtering ? null : cat ?? '__none';
  // Click a category to filter the list below; click it again to show everything.
  const pick = (id: string) => {
    const next = id === '__none' ? null : id;
    setCat(filtering && cat === next ? '__all' : next);
    requestAnimationFrame(() => document.getElementById('spend-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <>
      <PageHead title="Spending" right={<>
        <Check checked={withParents} onChange={setWithParents} label="Include parents" />
        <Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
      </>} />
      <div className="stats">
        <Stat label={span === 'month' ? monthName(now) : String(now.getFullYear())} value={money(total)} sub={`${money(total / days)} / day`} />
        <Stat label="Top category" value={by[0]?.cat.name ?? '—'} sub={by[0] ? money(by[0].total) : undefined} />
        <Stat label="Parents" value={money(parentTotal)} sub={withParents ? 'included' : 'not included'} />
      </div>
      <Section title="By category" right={<Segmented value={view} onChange={setView} options={[{ value: 'pie', label: 'Pie' }, { value: 'bars', label: 'Bars' }]} />}>
        <div className={view === 'pie' ? 'pie-wrap' : ''}>
          {view === 'pie' && <Pie slices={by.map((b) => ({ id: b.cat.id, label: b.cat.name, value: b.total, color: b.cat.color }))} size={260} center={{ label: 'Total', value: money(total) }} active={hover ?? selId} onActive={setHover} onPick={pick} />}
          <table className="plain cat-table">
            <tbody>
              {by.map((b) => (
                <tr key={b.cat.id} className={`click ${hover === b.cat.id ? 'hot' : ''} ${selId === b.cat.id ? 'sel' : ''}`} onMouseEnter={() => setHover(b.cat.id)} onMouseLeave={() => setHover(null)} onClick={() => pick(b.cat.id)} title={selId === b.cat.id ? 'Show all spending' : `Show only ${b.cat.name} below`}>
                  <td><CatIcon icon={b.cat.icon} color={b.cat.color} />{b.cat.name}</td>
                  {view === 'bars' && <td className="bar-cell"><Bar pct={b.total / max} color={b.cat.color} /></td>}
                  <td className="num right">{money(b.total)}</td>
                  <td className="num right muted">{pct(total ? b.total / total : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <div id="spend-list" />
      <Section
        title={filtering ? `${picked?.name ?? 'Uncategorized'} · ${rows.length} transaction${rows.length === 1 ? '' : 's'}` : 'All spending'}
        right={<div className="section-right">
          {filtering && <button className="btn ghost small" onClick={() => setCat('__all')}>Show all</button>}
          <div className="filter-cat"><CategoryPicker categories={[ALL, ...expenseCats]} value={cat} onChange={setCat} /></div>
        </div>}
      >
        {rows.length ? <TxTable rows={rows.slice(0, 200)} /> : <p className="muted">No spending here this {span}.</p>}
      </Section>
    </>
  );
}
