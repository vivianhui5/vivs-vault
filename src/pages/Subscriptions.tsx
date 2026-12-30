import { Fragment, useState } from 'react';
import { Ban, ChevronRight, Undo2, X } from 'lucide-react';
import { CatIcon } from '../components/CatIcon';
import { useVault } from '../store';
import { DAY, iso, parse, shortDate, today } from '../logic/dates';
import { FREQ_OPTIONS, findRecurring, withFreq } from '../logic/subscriptions';
import type { Freq, Recurring } from '../logic/subscriptions';
import { sum } from '../logic/selectors';
import { money, money2 } from '../logic/format';
import { PageHead, Section, Stat } from '../components/ui';
import { TxTable } from '../components/TxTable';

/** "today", "tomorrow", "in 5 days", "3 days late" */
function due(nextIso: string, now: Date): string {
  const d = Math.round((parse(nextIso).getTime() - now.getTime()) / DAY);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d > 1) return `in ${d} days`;
  return `${-d} day${d === -1 ? '' : 's'} late`;
}

export function Subscriptions() {
  const { data, dispatch } = useVault();
  const [open, setOpen] = useState<string | null>(null);
  const now = today();
  const freqs = data.prefs?.recurringFreq ?? {};
  // A schedule you picked wins over the guess.
  const all = findRecurring(data.transactions, data.categories, data.accounts, now)
    .map((r) => (freqs[r.key] ? withFreq(r, freqs[r.key] as Freq, now) : r))
    .sort((a, b) => a.next.localeCompare(b.next));
  const hidden = new Set(data.prefs?.hiddenRecurring ?? []);
  const cancelled = data.prefs?.cancelledRecurring ?? {};
  // Marked cancelled counts as stopped until a newer charge shows up.
  const isCancelled = (r: Recurring) => !!cancelled[r.key] && r.last <= cancelled[r.key];
  const visible = all.filter((r) => !hidden.has(r.key)).map((r) => (isCancelled(r) ? { ...r, stopped: true } : r));
  const active = visible.filter((r) => !r.stopped);
  const subs = active.filter((r) => r.isSubscription);
  const bills = active.filter((r) => !r.isSubscription);
  const stopped = visible.filter((r) => r.stopped);
  // The soonest charge still to come (a late one isn't "next").
  const todayIso = iso(now);
  const nextUp = active.find((r) => r.next >= todayIso);

  // ✕ removes it for good: it never comes back.
  const hide = (key: string) => dispatch({ type: 'setPrefs', patch: { hiddenRecurring: [...new Set([...hidden, key])] } });
  const setCancelled = (r: Recurring, on: boolean) => {
    const next = { ...cancelled };
    if (on) next[r.key] = r.last; else delete next[r.key];
    dispatch({ type: 'setPrefs', patch: { cancelledRecurring: next } });
  };
  const setFreq = (r: Recurring, freq: Freq) => {
    const next = { ...freqs, [r.key]: freq };
    dispatch({ type: 'setPrefs', patch: { recurringFreq: next } });
  };
  const cat = (id: string | null) => data.categories.find((c) => c.id === id);
  const card = (id: string) => {
    const a = data.accounts.find((x) => x.id === id);
    return a ? `${a.institution === 'Capital One' ? 'Cap One' : a.institution === 'Bank of America' ? 'BofA' : a.institution} ··${a.mask}` : '';
  };

  const table = (rows: Recurring[], muted = false) => (
    <table className={`plain budgets subs ${muted ? 'subs-muted' : ''}`}>
      <tbody>
        {rows.map((r) => {
          const c = cat(r.categoryId);
          const isOpen = open === r.key;
          const txs = isOpen ? data.transactions.filter((t) => r.txIds.includes(t.id)).sort((a, b) => b.date.localeCompare(a.date)) : [];
          return (
            <Fragment key={r.key}>
              <tr className={`click ${isOpen ? 'sel' : ''}`} onClick={() => setOpen(isOpen ? null : r.key)} aria-expanded={isOpen}>
                <td className="b-name">
                  <ChevronRight size={14} className={`b-chev ${isOpen ? 'open' : ''}`} aria-hidden="true" />
                  <CatIcon icon={c?.icon ?? 'repeat'} color={c?.color ?? '#C9C1D3'} />{r.name}
                </td>
                <td className="b-period muted" onClick={(e) => e.stopPropagation()}>
                  <select className="sub-freq" value={r.freq} aria-label={`How often ${r.name} charges`} onChange={(e) => setFreq(r, e.target.value as Freq)}>
                    {FREQ_OPTIONS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </td>
                <td className="muted small sub-card">{card(r.accountId)}</td>
                <td className="num right">{money2(r.amount)}</td>
                <td className="muted small right sub-next">
                  {r.stopped ? `${isCancelled(r) ? 'cancelled · ' : ''}last ${shortDate(r.last)}` : <span title={`Next charge ${shortDate(r.next)}`}><span className="sub-date">{shortDate(r.next)} · </span>{due(r.next, now)}</span>}
                </td>
                <td className="tx-edit sub-actions">
                  {isCancelled(r)
                    ? <button className="edit-btn" aria-label={`${r.name} isn’t cancelled`} title="Not cancelled"
                        onClick={(e) => { e.stopPropagation(); setCancelled(r, false); }}><Undo2 size={15} /></button>
                    : !r.stopped && <button className="edit-btn" aria-label={`Mark ${r.name} as cancelled`} title="Mark as cancelled"
                        onClick={(e) => { e.stopPropagation(); setCancelled(r, true); }}><Ban size={15} /></button>}
                  <button className="edit-btn" aria-label={`Remove ${r.name}`} title="Remove"
                    onClick={(e) => { e.stopPropagation(); hide(r.key); }}>
                    <X size={15} />
                  </button>
                </td>
              </tr>
              {isOpen && (
                <tr className="b-open">
                  <td colSpan={6}>
                    <p className="muted small sub-sum">{money2(r.monthly)} a month · {money(r.yearly)} a year</p>
                    <TxTable rows={txs} compact />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <>
      <PageHead title="Subscriptions" />
      <div className="stats">
        <Stat label="Per month" value={money(sum(active.map((r) => r.monthly)))} sub={`${active.length} active · ${money(sum(subs.map((r) => r.monthly)))} subscriptions`} />
        <Stat label="Per year" value={money(sum(active.map((r) => r.yearly)))} />
        <Stat label={nextUp ? `Next charge · ${nextUp.name}` : 'Next charge'} value={nextUp ? shortDate(nextUp.next) : '—'} sub={nextUp ? `${nextUp.name} · ${money2(nextUp.amount)}` : undefined} />
      </div>

      {subs.length > 0 && <Section title="Subscriptions">{table(subs)}</Section>}
      {bills.length > 0 && <Section title="Bills & other recurring">{table(bills)}</Section>}
      {stopped.length > 0 && <Section title="Stopped">{table(stopped, true)}</Section>}

    </>
  );
}
