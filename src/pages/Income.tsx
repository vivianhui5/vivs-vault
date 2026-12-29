import { useCallback, useState } from 'react';
import type { Category } from '../types';
import { newId } from '../store';
import { blankCategory } from '../components/CategoryEditor';
import { CategoryDrawer, MoreButton } from '../components/CategoryDrawer';
import { CatIcon } from '../components/CatIcon';
import { useVault } from '../store';
import { monthName, PERIOD_SHORT, today } from '../logic/dates';
import { byCategory, incomeRows, monthRange, sum, yearRange } from '../logic/selectors';
import { estimateYear, loadTax, saveTax } from '../logic/taxes';
import type { TaxSettings } from '../logic/taxes';
import { money, pct } from '../logic/format';
import { PageHead, Section, Segmented, Stat } from '../components/ui';
import { TxTable } from '../components/TxTable';
import { StackedBar } from '../components/StackedBar';
import type { Seg } from '../components/StackedBar';

export function Income() {
  const [tab, setTab] = useState<'overview' | 'taxes'>('overview');
  return (
    <>
      <PageHead title="Income" right={<Segmented value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'taxes', label: 'Taxes' }]} />} />
      {tab === 'overview' ? <Overview /> : <Taxes />}
    </>
  );
}

function Overview() {
  const { data } = useVault();
  const [span, setSpan] = useState<'month' | 'year'>('year');
  const now = today();
  const range = span === 'month' ? monthRange(now) : yearRange(now);
  const rows = incomeRows(data, range);
  const by = byCategory(rows, data.categories, (t) => t.amount);
  const total = sum(by.map((b) => b.total));
  const monthTotal = sum(incomeRows(data, monthRange(now)).map((t) => t.amount));
  const yearTotal = sum(incomeRows(data, yearRange(now)).map((t) => t.amount));
  // Every income category, with what it brought in; biggest first, empty ones last.
  const sources = data.categories
    .filter((c) => c.kind === 'income')
    .map((cat) => ({ cat, got: by.find((b) => b.cat.id === cat.id)?.total ?? 0 }))
    .sort((a, b) => b.got - a.got);
  const est = estimateYear(data, now);
  const [edit, setEdit] = useState<Category | null>(null);
  const close = useCallback(() => setEdit(null), []);

  return (
    <>
      <div className="stats">
        <Stat label={monthName(now)} value={money(monthTotal)} />
        <Stat label={String(now.getFullYear())} value={money(yearTotal)} />
        <Stat label="Avg / month" value={money(yearTotal / (now.getMonth() + 1))} />
        <Stat label={`Est. taxes · ${now.getFullYear()}`} value={money(est.total)} sub={`${pct(est.gross ? est.total / est.gross : 0)} of est. gross`} />
      </div>
      <Section
        title="Income sources"
        right={
          <div className="head-actions">
            <Segmented value={span} onChange={setSpan} options={[{ value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
            <button className="btn ghost small" onClick={() => setEdit(blankCategory(newId('cat'), 'income'))}>New</button>
          </div>
        }
      >
        <table className="plain income-src">
          <thead>
            <tr><th>Source</th><th className="num right">This {span}</th><th className="right">Share</th><th className="right">Expected</th><th /></tr>
          </thead>
          <tbody>
            {sources.map(({ cat: c, got }) => (
              <tr key={c.id} className={got > 0 ? '' : 'muted'}>
                <td>
                  <CatIcon icon={c.icon} color={c.color} />{c.name}{c.paycheck && <span className="muted small"> · paycheck</span>}
                  {total > 0 && got > 0 && <div className="src-bar"><span style={{ width: `${(got / total) * 100}%`, background: c.color }} /></div>}
                </td>
                <td className="num right">{money(got)}</td>
                <td className="num right">{total > 0 ? (got > 0 && got / total < 0.01 ? '<1%' : pct(got / total)) : '—'}</td>
                <td className="num right muted">{c.amount ? `${money(c.amount)} ${PERIOD_SHORT[c.period]}` : 'varies'}</td>
                <td className="tx-edit"><MoreButton label={`Edit ${c.name}`} onClick={() => setEdit(c)} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td>Total</td><td className="num right">{money(total)}</td><td className="num right">{total > 0 ? '100%' : '—'}</td><td /><td /></tr>
          </tfoot>
        </table>
      </Section>
      <Section title="Deposits">
        <TxTable rows={rows.slice(0, 60)} />
      </Section>
      <CategoryDrawer cat={edit} onClose={close} />
    </>
  );
}

function Taxes() {
  const { data } = useVault();
  const [s, setS] = useState<TaxSettings>(loadTax);
  const up = (p: Partial<TaxSettings>) => { const n = { ...s, ...p }; setS(n); saveTax(n); };
  const now = today();
  const e = estimateYear(data, now, s);
  const payCats = data.categories.filter((c) => c.paycheck);
  const num = (v: string) => Math.max(0, Number(v.replace(/[$,]/g, '')) || 0);

  const segs: Seg[] = [
    { key: 'take', label: 'Take-home', value: e.takeHome, color: '#86CFB3' },
    { key: 'ret', label: 'Pre-tax 401(k)', value: e.retirement, color: '#A8D8F0' },
    { key: 'other', label: 'Other pre-tax', value: e.otherPretax, color: '#CDE7F7' },
    { key: 'fed', label: 'Federal income tax', value: e.federal, color: '#C9A8E0', note: '2026 brackets' },
    { key: 'ss', label: 'Social Security', value: e.socialSecurity, color: '#F4A9C8', note: 'taxed at 6.2%' },
    { key: 'med', label: 'Medicare', value: e.medicare, color: '#F7C6DA', note: 'taxed at 1.45%' },
    { key: 'ma', label: 'Massachusetts', value: e.state, color: '#F7D9A8', note: 'taxed at 5%' },
  ].filter((x) => x.value > 0 || x.key === 'take');

  return (
    <>
      <div className="stats">
        <Stat label={`Take-home · ${now.getFullYear()}`} value={money(e.paid)} sub="paychecks deposited" />
        <Stat label="Est. gross pay" value={money(e.gross)} />
        <Stat label="Est. taxes" value={money(e.total)} sub={`${money(e.total / 12)} / month`} />
        <Stat label="Effective rate" value={pct(e.gross ? e.total / e.gross : 0)} sub="of gross" />
      </div>
      <div className="grid2">
        <Section title={`Where gross pay goes · ${now.getFullYear()}`}>
          {e.paid > 0 ? <StackedBar total={e.gross} segs={segs} totalLabel="Est. gross pay" shareLabel="Share of gross" /> : <p className="muted">No paychecks yet this year.</p>}
        </Section>
        <Section title="Assumptions">
          <div className="tax-form">
            <label className="field">
              <span>Filing status</span>
              <Segmented value={s.filing} onChange={(filing) => up({ filing })} options={[{ value: 'single', label: 'Single' }, { value: 'mfj', label: 'Married, jointly' }]} />
            </label>
            <label className="field">
              <span>Pre-tax 401(k) / year</span>
              <input className="num" inputMode="decimal" value={s.retirement} onChange={(ev) => up({ retirement: num(ev.target.value) })} />
            </label>
            <label className="field">
              <span>Other pre-tax / year</span>
              <input className="num" inputMode="decimal" value={s.otherPretax} onChange={(ev) => up({ otherPretax: num(ev.target.value) })} />
              <small className="muted">Health, dental, HSA, commuter.</small>
            </label>
            <div className="field">
              <span>Paychecks counted</span>
              <div className="muted small">{payCats.length ? payCats.map((c) => c.name).join(', ') : 'None yet'} · change on Overview → Income sources</div>
            </div>
          </div>
          <p className="muted small tax-note">
            Your paychecks arrive after tax, so this works backward from what was deposited to the gross pay that would leave it, using 2026 federal brackets, Social Security and Medicare, and Massachusetts’ 5% income tax.
            Interest, dividends and cash back have no tax withheld and aren’t included. It’s an estimate, not tax advice.
          </p>
        </Section>
      </div>
    </>
  );
}
