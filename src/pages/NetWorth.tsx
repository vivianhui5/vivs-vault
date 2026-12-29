import { useEffect, useState } from 'react';
import { useVault } from '../store';
import { accountFuture, defaultPlan, project } from '../logic/projection';
import type { Plans, YearPoint } from '../logic/projection';
import { money } from '../logic/format';
import { Check, PageHead, Section, Stat } from '../components/ui';

const KEY = 'vivs-vault:projection';
interface Settings { years: number; spread: number; realDollars: boolean; plans: Plans }

function loadSettings(): Settings | null {
  try { const r = localStorage.getItem(KEY); return r ? (JSON.parse(r) as Settings) : null; } catch { return null; }
}

function short(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return `$${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return money(n);
}

function Chart({ pts }: { pts: YearPoint[] }) {
  const W = 860, H = 300, L = 56, R = 16, T = 14, B = 28;
  const max = Math.max(...pts.map((p) => p.high)) * 1.05;
  const x = (i: number) => L + (i / (pts.length - 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const line = (k: 'low' | 'mid' | 'high') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[k])}`).join(' ');
  const band = `${line('high')} ${pts.map((_, i) => `L${x(pts.length - 1 - i)},${y(pts[pts.length - 1 - i].low)}`).join(' ')} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const step = pts.length > 16 ? 5 : pts.length > 8 ? 2 : 1;
  const million = pts.findIndex((p) => p.mid >= 1e6);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Projected net worth reaching about ${short(pts[pts.length - 1].mid)} by ${pts[pts.length - 1].year}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="sk-value">{short(t)}</text>
        </g>
      ))}
      {pts.map((p, i) => (i % step === 0 || i === pts.length - 1 ? <text key={p.year} x={x(i)} y={H - 8} textAnchor="middle" className="sk-value">{p.year}</text> : null))}
      <path d={band} fill="var(--accent-soft)" />
      <path d={line('low')} fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 3" />
      <path d={line('high')} fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 3" />
      <path d={line('mid')} fill="none" stroke="var(--accent-ink)" strokeWidth="2" />
      {million > 0 && (
        <g>
          <circle cx={x(million)} cy={y(pts[million].mid)} r="4" fill="var(--accent-ink)" />
          <text x={x(million)} y={y(pts[million].mid) - 10} textAnchor="middle" className="sk-label">✦ $1M in {pts[million].year}</text>
        </g>
      )}
    </svg>
  );
}

export function NetWorth() {
  const { data } = useVault();
  const own = data.accounts.filter((a) => !a.isParent);
  const [s, setS] = useState<Settings>(() => loadSettings() ?? { years: 20, spread: 0.03, realDollars: false, plans: Object.fromEntries(own.map((a) => [a.id, defaultPlan(a)])) });
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(s)); }, [s]);
  const plan = (id: string) => s.plans[id] ?? defaultPlan(own.find((a) => a.id === id)!);
  const setPlan = (id: string, p: Partial<{ rate: number; monthly: number }>) => setS({ ...s, plans: { ...s.plans, [id]: { ...plan(id), ...p } } });
  const pts = project(data.accounts, Object.fromEntries(own.map((a) => [a.id, plan(a.id)])), s.years, s.spread, s.realDollars ? 0.03 : 0);
  const end = pts[pts.length - 1];
  const at10 = pts[Math.min(10, pts.length - 1)];
  const monthly = own.reduce((t, a) => t + (a.type === 'credit' ? 0 : plan(a.id).monthly), 0);
  const growable = own.filter((a) => a.type !== 'credit' && a.type !== 'checking');

  return (
    <>
      <PageHead title="Net worth" right={<Check checked={s.realDollars} onChange={(v) => setS({ ...s, realDollars: v })} label="In today’s dollars" />} />
      <div className="stats">
        <Stat label="Today" value={money(pts[0].mid)} />
        <Stat label={`In 10 years`} value={short(at10.mid)} sub={`${short(at10.low)} – ${short(at10.high)}`} />
        <Stat label={`In ${s.years} years`} value={short(end.mid)} sub={`${short(end.low)} – ${short(end.high)}`} />
        <Stat label="Adding / month" value={money(monthly)} />
      </div>
      <Section title="Projection" right={
        <div className="row">
          <label className="small muted" htmlFor="yrs">Years</label>
          <input id="yrs" type="range" min={5} max={40} step={1} value={s.years} onChange={(e) => setS({ ...s, years: Number(e.target.value) })} />
          <span className="num small" style={{ width: 22 }}>{s.years}</span>
          <label className="small muted" htmlFor="spr" style={{ marginLeft: 12 }}>Range ±</label>
          <select id="spr" value={s.spread} onChange={(e) => setS({ ...s, spread: Number(e.target.value) })}>
            {[0.01, 0.02, 0.03, 0.04].map((v) => <option key={v} value={v}>{v * 100}%</option>)}
          </select>
        </div>
      }>
        <Chart pts={pts} />
      </Section>
      <Section title="Accounts">
        <table className="plain proj">
          <tbody>
            <tr className="muted small"><td>Account</td><td className="right">Today</td><td className="right">Monthly</td><td className="right">Return / yr</td><td className="right">In {s.years} yrs</td></tr>
            {growable.map((a) => {
              const p = plan(a.id);
              return (
                <tr key={a.id}>
                  <td><span className="acct-mark" style={{ background: a.color }} />{a.institution} {a.name}</td>
                  <td className="num right">{money(a.balance)}</td>
                  <td className="right"><input className="num narrow-in" type="number" min={0} step={50} value={p.monthly} onChange={(e) => setPlan(a.id, { monthly: Number(e.target.value) || 0 })} /></td>
                  <td className="right"><input className="num narrow-in" type="number" min={0} max={20} step={0.5} value={+(p.rate * 100).toFixed(2)} onChange={(e) => setPlan(a.id, { rate: (Number(e.target.value) || 0) / 100 })} />%</td>
                  <td className="num right">{short(accountFuture(a, p, s.years))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button className="btn ghost small" onClick={() => setS({ ...s, plans: Object.fromEntries(own.map((a) => [a.id, defaultPlan(a)])) })}>Reset to defaults</button>
      </Section>
    </>
  );
}
