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

export function Spending() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const [withParents, setWithParents] = useIncludeParents();
  const [view, setView] = useState<'pie' | 'bars'>('pie');
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const rows = spendingRows(data, range, withParents);
  const by = byCategory(rows, data.categories, spendOf);
  const total = sum(by.map((b) => b.total));
  const parentTotal = sum(rows.filter((t) => isParent(t, data.accounts)).map(spendOf));
  const days = span === 'month' ? now.getDate() : Math.ceil((now.getTime() - range[0].getTime()) / 86400000) + 1;
  const max = Math.max(1, ...by.map((b) => b.total));

  return (
    <>
      <PageHead title="Spending" right={<>
        <Check checked={withParents} onChange={setWithParents} label="Include parents" />
        <Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
      </>} />
      <div className="stats">
        <Stat label={span === 'month' ? monthName(now) : String(now.getFullYear())} value={money(total)} />
        <Stat label="Per day" value={money(total / days)} />
        <Stat label="Top category" value={by[0]?.cat.name ?? '—'} sub={by[0] ? money(by[0].total) : undefined} />
        <Stat label="Parents" value={money(parentTotal)} sub={withParents ? 'included' : 'not included'} />
      </div>
      <Section title="By category" right={<Segmented value={view} onChange={setView} options={[{ value: 'pie', label: 'Pie' }, { value: 'bars', label: 'Bars' }]} />}>
        <div className={view === 'pie' ? 'pie-wrap' : ''}>
          {view === 'pie' && <Pie slices={by.map((b) => ({ id: b.cat.id, label: b.cat.name, value: b.total, color: b.cat.color }))} size={260} center={{ label: 'Total', value: money(total) }} />}
          <table className="plain cat-table">
            <tbody>
              {by.map((b) => (
                <tr key={b.cat.id}>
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
      <Section title="All spending">
        <TxTable rows={rows.slice(0, 200)} />
      </Section>
    </>
  );
}
