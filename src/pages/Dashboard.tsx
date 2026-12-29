import { useState } from 'react';
import { CatIcon } from '../components/CatIcon';
import { useVault } from '../store';
import { useIncludeParents } from '../hooks/useIncludeParents';
import { today, PERIOD_SHORT, daysLeft, monthName } from '../logic/dates';
import { bucketProgress, budgetProgress, cashFlow, monthRange, yearRange } from '../logic/selectors';
import { money, pct } from '../logic/format';
import { Bar, Check, PageHead, Section, Segmented, Stat } from '../components/ui';
import { Sankey } from '../components/Sankey';
import { TxTable } from '../components/TxTable';

export function Dashboard() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const [withParents, setWithParents] = useIncludeParents();
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const flow = cashFlow(data, range, withParents);
  const budgets = data.categories.filter((c) => c.kind === 'expense' && !c.isBucket && c.amount);
  const buckets = data.categories.filter((c) => c.isBucket);
  const recent = data.transactions.filter((t) => !t.hidden).slice(0, 8);
  const label = span === 'month' ? `${monthName(now)} ${now.getFullYear()}` : String(now.getFullYear());

  return (
    <>
      <PageHead title={label} right={<Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />} />
      <div className="stats">
        <Stat label="Take-home" value={money(flow.totalIncome)} sub={flow.taxes > 0 ? `~${money(flow.taxes)} est. taxes` : undefined} />
        <Stat label="Spent" value={money(flow.totalSpend + flow.totalParents)} sub={withParents ? `incl. ${money(flow.totalParents)} parents` : 'parents not included'} />
        <Stat label="Invested" value={money(flow.saving)} />
        <Stat label="Left over" value={money(flow.leftOver)} tone={flow.leftOver < 0 ? 'neg' : 'pos'} />
      </div>

      <Section title="Cash flow" right={<Check checked={withParents} onChange={setWithParents} label="Include parents" />}>
        <Sankey flow={flow} />
      </Section>

      <div className="grid2">
        <Section title="Budgets" right={<a href="#/budgets" className="more">All</a>}>
          {budgets.map((c) => {
            const p = budgetProgress(data, c, now);
            return (
              <div className="mini" key={c.id}>
                <div className="mini-top">
                  <span><CatIcon icon={c.icon} color={c.color} />{c.name}</span>
                  <span className="num">{money(p.spent)} <span className="muted">/ {money(p.limit)}</span></span>
                </div>
                <Bar pct={p.pct} color={c.color} />
                <div className="mini-sub muted">{PERIOD_SHORT[c.period]} · {daysLeft(p.window, now)}d left</div>
              </div>
            );
          })}
        </Section>
        <Section title="Buckets" right={<a href="#/buckets" className="more">All</a>}>
          {buckets.map((c) => {
            const p = bucketProgress(data, c, now);
            return (
              <div className="mini" key={c.id}>
                <div className="mini-top">
                  <span><CatIcon icon={c.icon} color={c.color} />{c.name}</span>
                  <span className="num">{money(p.spent)} <span className="muted">/ {money(p.goal)}</span></span>
                </div>
                <Bar pct={p.pct} color={c.color} marker={p.pace} />
                <div className="mini-sub muted">{pct(p.pct)} used · {money(p.left)} left</div>
              </div>
            );
          })}
        </Section>
      </div>
      <Section title="Recent" right={<a href="#/transactions" className="more">All</a>}>
        <TxTable rows={recent} compact />
      </Section>
    </>
  );
}
