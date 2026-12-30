import { useState } from 'react';
import { CatIcon } from '../components/CatIcon';
import { PALETTE } from '../data/seed';
import { useVault } from '../store';
import { counts, isParent, spendOf, sum } from '../logic/selectors';
import { money } from '../logic/format';
import { shortDate } from '../logic/dates';
import { Check, PageHead, Section, Stat } from '../components/ui';
import { TxTable } from '../components/TxTable';
import type { Transaction } from '../types';

/** A steady pastel per tag, picked from its name. */
function tagColor(tag: string): string {
  let h = 0;
  for (const ch of tag) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

interface TagTotal { tag: string; total: number; txs: Transaction[]; first: string; last: string }

/** Every #tag with what you've spent under it, across all time: trips, events, anything that spans categories. */
export function Tags() {
  const { data } = useVault();
  const [open, setOpen] = useState<string | null>(null);
  const [withParents, setWithParents] = useState(false);

  const byTag = new Map<string, Transaction[]>();
  for (const t of data.transactions) {
    if (!t.tags?.length || !counts(t)) continue;
    if (!withParents && isParent(t, data.accounts)) continue;
    for (const raw of t.tags) {
      const tag = raw.toLowerCase();
      byTag.set(tag, [...(byTag.get(tag) ?? []), t]);
    }
  }
  const rows: TagTotal[] = [...byTag].map(([tag, txs]) => {
    const dates = txs.map((t) => t.date).sort();
    return { tag, total: sum(txs.map(spendOf)), txs: [...txs].sort((a, b) => b.date.localeCompare(a.date)), first: dates[0], last: dates[dates.length - 1] };
  }).sort((a, b) => b.total - a.total);
  const top = rows[0];
  const sel = rows.find((r) => r.tag === open);

  return (
    <>
      <PageHead title="Tags" right={<Check checked={withParents} onChange={setWithParents} label="Include parents" />} />
      <div className="stats">
        <Stat label="Tagged spending" value={money(sum(rows.map((r) => r.total)))} />
        <Stat label="Tags" value={String(rows.length)} />
        <Stat label={top ? `Biggest · #${top.tag}` : 'Biggest'} value={top ? money(top.total) : '—'} />
      </div>

      {rows.length ? (
        <>
          <div className="buckets">
            {rows.map((r) => (
              <div
                key={r.tag}
                role="button"
                tabIndex={0}
                aria-pressed={open === r.tag}
                className={`bucket ${open === r.tag ? 'sel' : ''}`}
                onClick={() => setOpen(open === r.tag ? null : r.tag)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(open === r.tag ? null : r.tag); } }}
              >
                <div className="bucket-top">
                  <CatIcon icon="hash" color={tagColor(r.tag)} size={36} />
                  <div className="bucket-info">
                    <div className="bucket-name">#{r.tag}</div>
                    <div className={`bucket-num num ${r.total < 0 ? 'pos' : ''}`}>{money(r.total)}</div>
                    <div className="muted small">
                      {r.txs.length} transaction{r.txs.length === 1 ? '' : 's'} · {r.first === r.last ? shortDate(r.first) : `${shortDate(r.first)} – ${shortDate(r.last)}`}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Section
            title={sel ? `#${sel.tag} · ${sel.txs.length} transaction${sel.txs.length === 1 ? '' : 's'}` : 'Pick a tag to see its transactions'}
            right={sel ? <button className="btn ghost small" onClick={() => setOpen(null)}>Close</button> : <span className="muted small">all time · refunds subtract</span>}
          >
            {sel ? <TxTable rows={sel.txs} /> : null}
          </Section>
        </>
      ) : (
        <p className="muted lede">No tags yet. Open a transaction with ⋮ and add a tag, like <b>japan-trip</b>, to group spending across categories. Rules can add tags for you too.</p>
      )}
    </>
  );
}
