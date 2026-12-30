import { useState } from 'react';
import { useVault } from '../store';
import { useIncludeParents } from '../hooks/useIncludeParents';
import { today, monthName } from '../logic/dates';
import { cashFlow, monthRange, yearRange } from '../logic/selectors';
import { money } from '../logic/format';
import { Check, PageHead, Section, Segmented, Stat } from '../components/ui';
import { Sankey } from '../components/Sankey';

export function Dashboard() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('month');
  const [withParents, setWithParents] = useIncludeParents();
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const flow = cashFlow(data, range, withParents);
  const label = span === 'month' ? `${monthName(now)} ${now.getFullYear()}` : String(now.getFullYear());

  return (
    <>
      <PageHead title={label} right={<Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />} />
      <div className="stats">
        <Stat label="Take-home" value={money(flow.totalIncome)} sub={flow.taxes > 0 ? `~${money(flow.taxes)} est. taxes` : undefined} />
        <Stat label="Spent" value={money(flow.totalSpend + flow.totalParents)} sub={withParents ? `incl. ${money(flow.totalParents)} parents` : 'parents not included'} />
        <Stat label="Left over" value={money(flow.leftOver)} tone={flow.leftOver < 0 ? 'neg' : 'pos'} sub={flow.saving > 0 ? `after ${money(flow.saving)} invested` : undefined} />
      </div>

      <Section title="Cash flow" right={<Check checked={withParents} onChange={setWithParents} label="Include parents" />}>
        <Sankey flow={flow} />
      </Section>

    </>
  );
}
