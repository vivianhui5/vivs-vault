import { CatIcon } from './CatIcon';
import { money } from '../logic/format';

export type Seg = { key: string; label: string; value: number; color: string; icon?: string; note?: string };

/**
 * Whole-number percentages that always add up to exactly 100: round everything down,
 * then give the leftover points to the parts that lost the most in rounding.
 */
function shares(values: number[], total: number): number[] {
  if (!total) return values.map(() => 0);
  const raw = values.map((v) => (v / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; out[i]++; left--; }
  return out;
}

/** One bar split into parts of a whole, with a list of amounts and shares underneath. */
export function StackedBar({ segs, total, totalLabel = 'Total', shareLabel = 'Share' }: { segs: Seg[]; total: number; totalLabel?: string; shareLabel?: string }) {
  const pcts = shares(segs.map((s) => s.value), total);
  return (
    <div className="stack-wrap">
      <div className="stack" role="img" aria-label={segs.map((s, i) => `${s.label} ${pcts[i]}%`).join(', ')}>
        {segs.filter((s) => s.value > 0).map((s) => (
          <span key={s.key} style={{ width: `${(s.value / total) * 100}%`, background: s.color }} title={`${s.label} · ${money(s.value)}`} />
        ))}
      </div>
      <table className="plain stack-list">
        <thead>
          <tr><th /><th className="num right">Amount</th><th className="num right">{shareLabel}</th></tr>
        </thead>
        <tbody>
          {segs.map((s, i) => (
            <tr key={s.key}>
              <td>{s.icon !== undefined ? <CatIcon icon={s.icon} color={s.color} /> : <span className="sq" style={{ background: s.color }} />}{s.label}{s.note && <span className="muted small stack-note">· {s.note}</span>}</td>
              <td className="num right">{money(s.value)}</td>
              <td className="num right muted">{pcts[i]}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td>{totalLabel}</td><td className="num right">{money(total)}</td><td className="num right muted">100%</td></tr>
        </tfoot>
      </table>
    </div>
  );
}

