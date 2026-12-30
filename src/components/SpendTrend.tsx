import { money } from '../logic/format';

export interface TrendPoint { key: string; label: string; own: number; parents: number; selected?: boolean }

const W = 900, H = 220, PAD_L = 48, PAD_B = 26, PAD_T = 12;
const OWN = '#C9B6F0', PARENTS = '#E58BB5';

/** Monthly spending bars; your spending with your parents' stacked on top when included. Click a month to open it. */
export function SpendTrend({ points, onPick }: { points: TrendPoint[]; onPick?: (key: string) => void }) {
  const max = Math.max(1, ...points.map((p) => p.own + p.parents));
  const step = niceStep(max / 3);
  const top = Math.ceil(max / step) * step;
  const plotW = W - PAD_L, plotH = H - PAD_T - PAD_B;
  const slot = plotW / Math.max(1, points.length);
  const barW = Math.min(46, slot * 0.62);
  const y = (v: number) => PAD_T + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const avg = points.length ? points.reduce((s, p) => s + p.own + p.parents, 0) / points.length : 0;

  return (
    <svg className="trend" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Spending by month">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} className="trend-grid" />
          <text x={PAD_L - 8} y={y(t) + 4} textAnchor="end" className="trend-axis">{short(t)}</text>
        </g>
      ))}
      {avg > 0 && (
        <g>
          <line x1={PAD_L} x2={W} y1={y(avg)} y2={y(avg)} className="trend-avg" />
          <text x={W - 4} y={y(avg) - 5} textAnchor="end" className="trend-axis trend-avg-label">avg {short(avg)}</text>
        </g>
      )}
      {points.map((p, i) => {
        const x = PAD_L + i * slot + (slot - barW) / 2;
        const total = p.own + p.parents;
        return (
          <g key={p.key} className={`trend-bar ${p.selected ? 'on' : ''} ${onPick ? 'click' : ''}`} onClick={() => onPick?.(p.key)}>
            <title>{`${p.label}: ${money(total)}${p.parents ? ` (parents ${money(p.parents)})` : ''}`}</title>
            <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill="transparent" />
            <rect x={x} y={y(p.own)} width={barW} height={Math.max(0, y(0) - y(p.own))} fill={OWN} />
            {p.parents > 0 && <rect x={x} y={y(total)} width={barW} height={Math.max(0, y(p.own) - y(total))} fill={PARENTS} />}
            <text x={x + barW / 2} y={H - 8} textAnchor="middle" className={`trend-axis ${p.selected ? 'sel' : ''}`}>{p.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function short(v: number): string {
  return v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace(/\.0$/, '')}k` : `$${Math.round(v)}`;
}
