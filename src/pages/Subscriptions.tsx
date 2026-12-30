import { Fragment, useState } from 'react';
import { ChevronRight, X, Undo2 } from 'lucide-react';
import { CatIcon } from '../components/CatIcon';
import { useVault } from '../store';
import { DAY, parse, shortDate, today } from '../logic/dates';
import { findRecurring } from '../logic/subscriptions';
import type { Recurring } from '../logic/subscriptions';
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
  const [showHidden, setShowHidden] = useState(false);
  const now = today();
  const all = findRecurring(data.transactions, data.categories, data.accounts, now);
  const hidden = new Set(data.prefs?.hiddenRecurring ?? []);
  const cancelled = data.prefs?.cancelledRecurring ?? {};
  // Marked cancelled counts as stopped until a newer charge shows up.
  const isCancelled = (r: Recurring) => !!cancelled[r.key] && r.last <= cancelled[r.key];
  const visible = all.filter((r) => !hidden.has(r.key)).map((r) => (isCancelled(r) ? { ...r, stopped: true } : r));
  const active = visible.filter((r) => !r.stopped);
  const subs = active.filter((r) => r.isSubscription);
  const bills = active.filter((r) => !r.isSubscription);
  const stopped = visible.filter((r) => r.stopped);
  const hiddenList = all.filter((r) => hidden.has(r.key));
  const nextUp = active[0];

  const setHidden = (key: string, on: boolean) => {
    const next = new Set(hidden);
    if (on) next.add(key); else next.delete(key);
    dispatch({ type: 'setPrefs', patch: { hiddenRecurring: [...next] } });
  };
  const setCancelled = (r: Recurring, on: boolean) => {
    const next = { ...cancelled };
    if (on) next[r.key] = r.last; else delete next[r.key];
    dispatch({ type: 'setPrefs', patch: { cancelledRecurring: next } });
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
          const isHidden = hidden.has(r.key);
          return (
            <Fragment key={r.key}>
              <tr className={`click ${isOpen ? 'sel' : ''}`} onClick={() => setOpen(isOpen ? null : r.key)} aria-expanded={isOpen}>
                <td className="b-name">
                  <ChevronRight size={14} className={`b-chev ${isOpen ? 'open' : ''}`} aria-hidden="true" />
                  <CatIcon icon={c?.icon ?? 'repeat'} color={c?.color ?? '#C9C1D3'} />{r.name}
                </td>
                <td className="b-period muted">{r.freq}</td>
                <td className="muted small sub-card">{card(r.accountId)}</td>
                <td className="num right">{money2(r.amount)}</td>
                <td className="muted small right sub-next">
                  {r.stopped ? `${isCancelled(r) ? 'cancelled · ' : ''}last ${shortDate(r.last)}` : <span title={`Next charge ${shortDate(r.next)}`}><span className="sub-date">{shortDate(r.next)} · </span>{due(r.next, now)}</span>}
                </td>
                <td className="tx-edit">
                  <button className="edit-btn" aria-label={isHidden ? `Show ${r.name} again` : `${r.name} isn’t a subscription`}
                    title={isHidden ? 'Show again' : 'Not a subscription'}
                    onClick={(e) => { e.stopPropagation(); setHidden(r.key, !isHidden); }}>
                    {isHidden ? <Undo2 size={15} /> : <X size={15} />}
                  </button>
                </td>
              </tr>
              {isOpen && (
                <tr className="b-open">
                  <td colSpan={6}>
                    <div className="sub-open-head">
                      <p className="muted small sub-sum">{money2(r.monthly)} a month · {money(r.yearly)} a year</p>
                      {isCancelled(r)
                        ? <button className="btn ghost small" onClick={() => setCancelled(r, false)}>Not cancelled</button>
                        : !r.stopped && <button className="btn ghost small" onClick={() => setCancelled(r, true)}>Mark as cancelled</button>}
                    </div>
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
        <Stat label="Next charge" value={nextUp ? shortDate(nextUp.next) : '—'} sub={nextUp ? `${nextUp.name} · ${money2(nextUp.amount)}` : undefined} />
      </div>

      {!all.length && <p className="muted lede">No repeating charges yet. Once a merchant charges you on a schedule two or more times, it shows up here.</p>}
      {subs.length > 0 && <Section title="Subscriptions">{table(subs)}</Section>}
      {bills.length > 0 && <Section title="Bills & other recurring">{table(bills)}</Section>}
      {stopped.length > 0 && <Section title="Stopped" right={<span className="muted small">cancelled, or no charge since it was due</span>}>{table(stopped, true)}</Section>}

      <p className="muted small lede">
        Found automatically from charges that repeat on a schedule at a steady price, plus anything you tag #subscription or put in Subscriptions. Open one to mark it cancelled; a new charge brings it back. Tap ✕ on anything that isn’t one.
        {hiddenList.length > 0 && <> <button className="linkish" onClick={() => setShowHidden(!showHidden)}>{showHidden ? 'Hide' : 'Show'} {hiddenList.length} hidden</button></>}
      </p>
      {showHidden && hiddenList.length > 0 && <Section title="Hidden">{table(hiddenList, true)}</Section>}
    </>
  );
}
