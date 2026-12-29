import { useState } from 'react';
import { Jar } from '../components/Jar';
import type { Category } from '../types';
import { newId, useVault } from '../store';
import { today } from '../logic/dates';
import { bucketProgress, sum, yearRange, counts } from '../logic/selectors';
import { inWindow } from '../logic/dates';
import { money, pct } from '../logic/format';
import { PageHead, Section, Stat } from '../components/ui';
import { blankCategory, CategoryEditor } from '../components/CategoryEditor';
import { TxTable } from '../components/TxTable';

export function Buckets() {
  const { data } = useVault();
  const [edit, setEdit] = useState<Category | null>(null);
  const now = today();
  const buckets = data.categories.filter((c) => c.isBucket);
  const prog = buckets.map((c) => bucketProgress(data, c, now));
  const ids = new Set(buckets.map((b) => b.id));
  const yr = yearRange(now);
  const activity = data.transactions.filter((t) => t.categoryId && ids.has(t.categoryId) && counts(t) && inWindow(t.date, yr));

  return (
    <>
      <PageHead title={`Buckets ${now.getFullYear()}`} right={<button className="btn" onClick={() => setEdit(blankCategory(newId('cat'), 'expense', true))}>New bucket</button>} />
      <div className="stats">
        <Stat label="Yearly goals" value={money(sum(prog.map((p) => p.goal)))} />
        <Stat label="Used" value={money(sum(prog.map((p) => p.spent)))} />
        <Stat label="Left" value={money(sum(prog.map((p) => p.left)))} />
        <Stat label="Set aside / month" value={money(sum(prog.map((p) => p.monthly)))} />
      </div>
      <div className={`split-view ${edit ? 'open' : ''}`}>
        <div>
          <div className="buckets">
            {prog.map((p) => (
              <button key={p.cat.id} className={`bucket ${edit?.id === p.cat.id ? 'sel' : ''}`} onClick={() => setEdit(p.cat)}>
                <div className="bucket-top">
                  <Jar fill={p.goal ? p.left / p.goal : 0} color={p.cat.color} icon={p.cat.icon} />
                  <div>
                    <div className="bucket-name">{p.cat.name}</div>
                    <div className="bucket-num num">{money(p.left)}<span className="muted"> left</span></div>
                    <div className="muted small num">{money(p.spent)} of {money(p.goal)} used · {pct(p.pct)}</div>
                  </div>
                </div>
                <div className="muted small">{p.pct <= p.pace ? '✦ On track' : 'Ahead of pace'} · {money(p.monthly)}/mo</div>
              </button>
            ))}
          </div>
          <Section title="Activity">
            <TxTable rows={activity} />
          </Section>
        </div>
        {edit && <CategoryEditor key={edit.id} cat={edit} onClose={() => setEdit(null)} />}
      </div>
    </>
  );
}
