import { Fragment, useState } from 'react';
import { ChevronRight, Hash } from 'lucide-react';
import { useVault } from '../store';
import { counts, isParent, spendOf, sum } from '../logic/selectors';
import { money, money2 } from '../logic/format';
import { shortDate } from '../logic/dates';
import { Check, PageHead, Section, Stat } from '../components/ui';
import { TxTable } from '../components/TxTable';
import type { Transaction } from '../types';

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

  return (
    <>
      <PageHead title="Tags" right={<Check checked={withParents} onChange={setWithParents} label="Include parents" />} />
      <div className="stats">
        <Stat label="Tagged spending" value={money(sum(rows.map((r) => r.total)))} />
        <Stat label="Tags" value={String(rows.length)} />
        <Stat label="Biggest" value={top ? `#${top.tag}` : '—'} sub={top ? money(top.total) : undefined} />
      </div>

      {rows.length ? (
        <Section title="By tag" right={<span className="muted small">all time · refunds subtract</span>}>
          <table className="plain budgets subs">
            <tbody>
              {rows.map((r) => {
                const isOpen = open === r.tag;
                return (
                  <Fragment key={r.tag}>
                    <tr className={`click ${isOpen ? 'sel' : ''}`} onClick={() => setOpen(isOpen ? null : r.tag)} aria-expanded={isOpen}>
                      <td className="b-name">
                        <ChevronRight size={14} className={`b-chev ${isOpen ? 'open' : ''}`} aria-hidden="true" />
                        <span className="tag-mark"><Hash size={13} strokeWidth={2} /></span>{r.tag}
                      </td>
                      <td className="muted small">{r.txs.length} transaction{r.txs.length === 1 ? '' : 's'}</td>
                      <td className="muted small">{r.first === r.last ? shortDate(r.first) : `${shortDate(r.first)} – ${shortDate(r.last)}`}</td>
                      <td className={`num right ${r.total < 0 ? 'pos' : ''}`}>{money2(r.total)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="b-open">
                        <td colSpan={4}><TxTable rows={r.txs} compact /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Section>
      ) : (
        <p className="muted lede">No tags yet. Open a transaction with ⋮ and add a tag, like <b>japan-trip</b>, to group spending across categories. Rules can add tags for you too.</p>
      )}
    </>
  );
}
