import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useVault } from '../store';
import { useIncludeParents } from '../hooks/useIncludeParents';
import { today, monthName } from '../logic/dates';
import { cashFlow, monthRange, yearRange } from '../logic/selectors';
import { money } from '../logic/format';
import { Check, PageHead, Section, Segmented, Stat } from '../components/ui';
import { Sankey } from '../components/Sankey';
import { SpendTrend } from '../components/SpendTrend';
import type { TrendPoint } from '../components/SpendTrend';

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Dashboard() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  // How many months (or years) back from now you're looking.
  const [back, setBack] = useState(0);
  const [withParents, setWithParents] = useIncludeParents();
  const now = today();
  const at = span === 'month' ? new Date(now.getFullYear(), now.getMonth() - back, 1) : new Date(now.getFullYear() - back, 0, 1);
  const range = span === 'month' ? monthRange(at) : yearRange(at);
  const flow = cashFlow(data, range, withParents);
  const label = span === 'month' ? `${monthName(at)} ${at.getFullYear()}` : String(at.getFullYear());
  const changeSpan = (s: 'month' | 'year') => { setSpan(s); setBack(0); };

  // Trend: the 12 months ending at the month you're looking at, or every month of that year.
  const months = span === 'month'
    ? Array.from({ length: 12 }, (_, i) => new Date(at.getFullYear(), at.getMonth() - 11 + i, 1))
    : Array.from({ length: 12 }, (_, i) => new Date(at.getFullYear(), i, 1)).filter((m) => m <= now);
  const points: TrendPoint[] = months.map((m) => {
    const f = cashFlow(data, monthRange(m), withParents);
    return { key: `${m.getFullYear()}-${m.getMonth()}`, label: SHORT[m.getMonth()], own: Math.max(0, f.totalSpend), parents: Math.max(0, f.totalParents), selected: span === 'month' && m.getTime() === at.getTime() };
  });
  const pick = (key: string) => {
    const [y, mo] = key.split('-').map(Number);
    setSpan('month');
    setBack((now.getFullYear() - y) * 12 + (now.getMonth() - mo));
  };

  return (
    <>
      <PageHead
        title={label}
        right={
          <>
            <div className="period-nav">
              <button className="icon" onClick={() => setBack(back + 1)} aria-label={`Previous ${span}`}><ChevronLeft size={18} /></button>
              <button className="btn ghost small" onClick={() => setBack(0)} disabled={back === 0}>{span === 'month' ? 'This month' : 'This year'}</button>
              <button className="icon" onClick={() => setBack(Math.max(0, back - 1))} disabled={back === 0} aria-label={`Next ${span}`}><ChevronRight size={18} /></button>
            </div>
            <Segmented value={span} onChange={changeSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
          </>
        }
      />
      <div className="home-top">
        <div className="stats">
          <Stat label="Take-home" value={money(flow.totalIncome)} sub={flow.taxes > 0 ? `~${money(flow.taxes)} est. taxes` : undefined} />
          <Stat label="Spent" value={money(flow.totalSpend + flow.totalParents)} sub={withParents ? `incl. ${money(flow.totalParents)} parents` : 'parents not included'} />
          <Stat label="Left over" value={money(flow.leftOver)} tone={flow.leftOver < 0 ? 'neg' : 'pos'} sub={flow.saving > 0 ? `after ${money(flow.saving)} invested` : undefined} />
        </div>
        <Section title="Spending by month" right={withParents ? <span className="trend-key"><i style={{ background: '#C9B6F0' }} />You <i style={{ background: '#E58BB5' }} />Parents</span> : undefined}>
          <SpendTrend points={points} onPick={pick} />
        </Section>
      </div>

      <Section title="Cash flow" right={<Check checked={withParents} onChange={setWithParents} label="Include parents" />}>
        <Sankey flow={flow} height={380} />
      </Section>

    </>
  );
}
