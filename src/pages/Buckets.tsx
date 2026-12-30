import { useCallback, useState } from 'react';
import { Jar } from '../components/Jar';
import type { Category } from '../types';
import { newId, useVault } from '../store';
import { today } from '../logic/dates';
import { bucketProgress, sum, yearRange, counts } from '../logic/selectors';
import { inWindow } from '../logic/dates';
import { money, pct } from '../logic/format';
import { PageHead, Section, Stat } from '../components/ui';
import { blankCategory } from '../components/CategoryEditor';
import { CategoryDrawer, MoreButton } from '../components/CategoryDrawer';
import { TxTable } from '../components/TxTable';

export function Buckets() {
  const { data } = useVault();
  const [edit, setEdit] = useState<Category | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const now = today();
  const buckets = data.categories.filter((c) => c.isBucket);
  const prog = buckets.map((c) => bucketProgress(data, c, now));
  const ids = new Set(buckets.map((b) => b.id));
  const yr = yearRange(now);
  const activity = data.transactions.filter((t) => t.categoryId && ids.has(t.categoryId) && counts(t) && inWindow(t.date, yr));
  const sel = buckets.find((b) => b.id === open);
  const rows = sel ? activity.filter((t) => t.categoryId === sel.id) : activity;
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id));

  return (
    <>
      <PageHead title={`Buckets ${now.getFullYear()}`} right={<button className="btn" onClick={() => setEdit(blankCategory(newId('cat'), 'expense', true))}>New bucket</button>} />
      <div className="stats">
        <Stat label="Yearly goals" value={money(sum(prog.map((p) => p.goal)))} sub={`${money(sum(prog.map((p) => p.monthly)))} / month`} />
        <Stat label="Used" value={money(sum(prog.map((p) => p.spent)))} />
        <Stat label="Left" value={money(sum(prog.map((p) => p.left)))} />
      </div>
      <div className="buckets">
        {prog.map((p) => (
          <div
            key={p.cat.id}
            role="button"
            tabIndex={0}
            aria-pressed={open === p.cat.id}
            className={`bucket ${open === p.cat.id ? 'sel' : ''}`}
            onClick={() => toggle(p.cat.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(p.cat.id); } }}
          >
            <div className="bucket-top">
              <Jar fill={p.goal ? p.left / p.goal : 0} color={p.cat.color} icon={p.cat.icon} />
              <div className="bucket-info">
                <div className="bucket-name">{p.cat.name}</div>
                <div className="bucket-num num">{money(p.left)}<span className="muted"> left</span></div>
                <div className="muted small num">{money(p.spent)} of {money(p.goal)} used · {pct(p.pct)}</div>
              </div>
              <span className="bucket-more"><MoreButton label={`Edit ${p.cat.name}`} onClick={() => setEdit(p.cat)} /></span>
            </div>
            <div className="muted small">{p.pct <= p.pace ? '✦ On track' : 'Ahead of pace'} · {money(p.monthly)}/mo</div>
          </div>
        ))}
      </div>
      <Section
        title={sel ? `${sel.name} · ${rows.length} transaction${rows.length === 1 ? '' : 's'}` : 'Activity'}
        right={sel ? <button className="btn ghost small" onClick={() => setOpen(null)}>Show all buckets</button> : undefined}
      >
        {rows.length ? <TxTable rows={rows} /> : <p className="muted">Nothing in {sel?.name ?? 'your buckets'} yet this year.</p>}
      </Section>
      <CategoryDrawer cat={edit} onClose={close} />
    </>
  );
}
