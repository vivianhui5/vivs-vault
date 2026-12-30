import { Fragment, useCallback, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { CatIcon } from '../components/CatIcon';
import type { Category } from '../types';
import { newId, useVault } from '../store';
import { daysLeft, monthName, PERIOD_SHORT, shortDate, today, addDays, iso } from '../logic/dates';
import { budgetProgress, budgetRows, spendOf, sum } from '../logic/selectors';
import { money } from '../logic/format';
import { Bar, Check, PageHead, Section, Stat } from '../components/ui';
import { useIncludeParents } from '../hooks/useIncludeParents';
import { blankCategory } from '../components/CategoryEditor';
import { CategoryDrawer, MoreButton } from '../components/CategoryDrawer';
import { TxTable } from '../components/TxTable';
import { monthRange } from '../logic/selectors';

const THIS: Record<Category['period'], string> = { weekly: 'this week', biweekly: 'these 2 weeks', monthly: 'this month', yearly: 'this year' };

export function Budgets() {
  const { data } = useVault();
  const [withParents, setWithParents] = useIncludeParents();
  const [edit, setEdit] = useState<Category | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const now = today();
  const spend = data.categories.filter((c) => c.kind === 'expense' && !c.isBucket);
  const groups = [...new Set(spend.map((c) => c.group))];
  const progress = spend.filter((c) => c.amount).map((c) => budgetProgress(data, c, now, withParents));
  const monthly = (c: Category) => (c.amount ?? 0) * ({ weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, yearly: 1 / 12 })[c.period];
  const over = progress.filter((p) => p.pct > 1).length;
  // The month as a whole: every budget turned into a monthly amount (a $30 weekly budget is $130 a month,
  // a $1,200 yearly one $100), against what those categories spent this calendar month.
  const budgeted = spend.filter((c) => c.amount);
  const monthBudget = sum(budgeted.map(monthly));
  const monthSpent = sum(budgeted.map((c) => sum(budgetRows(data, c.id, monthRange(now), withParents).map(spendOf))));
  const diff = monthBudget - monthSpent;

  return (
    <>
      <PageHead title="Budgets" right={<>
        <Check checked={withParents} onChange={setWithParents} label="Include parents" />
        <button className="btn" onClick={() => setEdit(blankCategory(newId('cat'), 'expense'))}>New category</button>
      </>} />
      <div className="stats">
        <Stat label="Budgeted / month" value={money(monthBudget)} />
        <Stat label={`${diff >= 0 ? 'Under' : 'Over'} budget · ${monthName(now)}`} value={money(Math.abs(diff))}
          tone={diff >= 0 ? 'pos' : 'neg'} sub={`${money(monthSpent)} of ${money(monthBudget)} spent`} />
        <Stat label="Categories over" value={String(over)} tone={over ? 'neg' : undefined} />
      </div>
      {groups.map((g) => (
        <Section key={g} title={g}>
          <table className="plain budgets">
            <tbody>
              {spend.filter((c) => c.group === g).map((c) => {
                const p = c.amount ? budgetProgress(data, c, now, withParents) : null;
                const isOpen = open === c.id;
                // No budget: just what you've spent in its time frame.
                const free = p ? null : budgetProgress(data, c, now, withParents);
                // This period's transactions when there's a budget, otherwise this month's.
                const rows = isOpen ? budgetRows(data, c.id, (p ?? free)?.window ?? monthRange(now), withParents) : [];
                return (
                  <Fragment key={c.id}>
                    <tr className={`click ${isOpen ? 'sel' : ''}`} onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}>
                      <td className="b-name">
                        <ChevronRight size={14} className={`b-chev ${isOpen ? 'open' : ''}`} aria-hidden="true" />
                        <CatIcon icon={c.icon} color={c.color} />{c.name}
                      </td>
                      <td className="b-period muted">{c.amount ? PERIOD_SHORT[c.period] : THIS[c.period]}{c.amount && c.rollover ? ' · rolls over' : ''}</td>
                      <td className="b-bar">{p && <Bar pct={p.pct} color={c.color} />}</td>
                      <td className="num right">{p ? <>{money(p.spent)} <span className="muted">/ {money(p.limit)}</span></> : free ? money(free.spent) : ''}</td>
                      <td className={`num right b-left ${p && p.left < 0 ? 'neg' : 'muted'}`}>{p ? (p.left < 0 ? `${money(-p.left)} over` : `${money(p.left)} left`) : ''}</td>
                      <td className="muted small right b-days">{p ? <span title={`${shortDate(iso(p.window[0]))} – ${shortDate(iso(addDays(p.window[1], -1)))}`}>{daysLeft(p.window, now)}d left</span> : ''}</td>
                      <td className="tx-edit"><MoreButton label={`Edit ${c.name}`} onClick={() => setEdit(c)} /></td>
                    </tr>
                    {isOpen && (
                      <tr className="b-open">
                        <td colSpan={7}>
                          {rows.length
                            ? <TxTable rows={rows} compact />
                            : <p className="muted small b-empty">Nothing in {c.name} {p ? 'this period' : THIS[c.period]} yet.</p>}
                          <a className="more small" href="#/transactions">All transactions</a>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </Section>
      ))}
      <p className="muted small lede">Income categories live on Income, and investments on Savings.</p>
      <CategoryDrawer cat={edit} onClose={close} />
    </>
  );
}
