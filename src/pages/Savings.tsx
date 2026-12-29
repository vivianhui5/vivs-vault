import { useCallback, useState } from 'react';
import type { Category } from '../types';
import { CatIcon } from '../components/CatIcon';
import { newId, useVault } from '../store';
import { monthName, today } from '../logic/dates';
import { byCategory, cashFlow, monthRange, savingRows, sum, yearRange } from '../logic/selectors';
import { money, pct } from '../logic/format';
import { PageHead, Section, Segmented, Stat } from '../components/ui';
import { StackedBar } from '../components/StackedBar';
import { TxTable } from '../components/TxTable';
import { blankCategory } from '../components/CategoryEditor';
import { CategoryDrawer, MoreButton } from '../components/CategoryDrawer';

/** Money you moved into investments and savings: Schwab, your Roth, Marcus... */
export function Savings() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('year');
  const [edit, setEdit] = useState<Category | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const amt = (t: { amount: number }) => -t.amount; // money moved out of checking into savings
  const rows = savingRows(data, range);
  const by = byCategory(rows, data.categories, amt).filter((b) => b.total > 0);
  const total = sum(by.map((b) => b.total));
  const month = sum(savingRows(data, monthRange(now)).map(amt));
  const year = sum(savingRows(data, yearRange(now)).map(amt));
  const takeHome = cashFlow(data, yearRange(now), false).totalIncome;
  const cats = data.categories.filter((c) => c.kind === 'saving');

  return (
    <>
      <PageHead title="Savings" right={<button className="btn" onClick={() => setEdit(blankCategory(newId('cat'), 'saving'))}>New category</button>} />
      <div className="stats">
        <Stat label={monthName(now)} value={money(month)} tone="pos" />
        <Stat label={String(now.getFullYear())} value={money(year)} tone="pos" />
        <Stat label="Avg / month" value={money(year / (now.getMonth() + 1))} />
        <Stat label="Of take-home" value={pct(takeHome > 0 ? year / takeHome : 0)} sub={`${now.getFullYear()} savings rate`} />
      </div>
      <div className="grid2">
        <Section title="Where it went" right={<Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />}>
          {total > 0
            ? <StackedBar total={total} segs={by.map((b) => ({ key: b.cat.id, label: b.cat.name, value: b.total, color: b.cat.color, icon: b.cat.icon ?? '' }))} />
            : <p className="muted">Nothing saved this {span} yet.</p>}
        </Section>
        <Section title="Savings categories">
          <table className="plain">
            <tbody>
              {cats.map((c) => (
                <tr key={c.id}>
                  <td><CatIcon icon={c.icon} color={c.color} />{c.name}</td>
                  <td className="num right">{c.amount ? money(c.amount) : '—'}</td>
                  <td className="muted">{c.amount ? `goal / ${c.period === 'yearly' ? 'year' : 'month'}` : 'no goal'}</td>
                  <td className="tx-edit"><MoreButton label={`Edit ${c.name}`} onClick={() => setEdit(c)} /></td>
                </tr>
              ))}
              {!cats.length && <tr><td className="muted">No savings categories yet.</td></tr>}
            </tbody>
          </table>
          <p className="muted small">Transfers in these categories count as saved, not spent, and stay out of budgets.</p>
        </Section>
      </div>
      <Section title="Transfers">
        {rows.length ? <TxTable rows={rows.slice(0, 100)} /> : <p className="muted">No transfers this {span}.</p>}
      </Section>
      <CategoryDrawer cat={edit} onClose={close} />
    </>
  );
}
