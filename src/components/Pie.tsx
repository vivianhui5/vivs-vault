import { useState } from 'react';
import { money } from '../logic/format';

export interface Slice { id: string; label: string; value: number; color: string }

/**
 * Donut chart. Point at a slice to see its name, amount and share in the middle.
 * Pass `active`/`onActive` to link it to a list beside it (hovering a row lights its slice).
 */
export function Pie({ slices, size = 240, center, active, onActive, onPick }: {
  slices: Slice[]; size?: number; center?: { label: string; value: string };
  active?: string | null; onActive?: (id: string | null) => void; onPick?: (id: string) => void;
}) {
  const [own, setOwn] = useState<string | null>(null);
  const hot = active !== undefined ? active : own;
  const setHot = (id: string | null) => { setOwn(id); onActive?.(id); };
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = size / 2;
  const inner = r * 0.62;
  const grow = r * 0.035;
  let a = -Math.PI / 2;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const da = (s.value / total) * Math.PI * 2;
      const a0 = a;
      const a1 = a + da;
      a = a1;
      const on = hot === s.id;
      const dim = hot != null && !on;
      const R = on ? r : r - grow;
      const common = {
        onMouseEnter: () => setHot(s.id),
        onMouseLeave: () => setHot(null),
        onClick: onPick ? () => onPick(s.id) : undefined,
        style: { cursor: onPick ? 'pointer' : 'default', opacity: dim ? 0.35 : 1, transition: 'opacity .12s' },
      };
      if (da >= Math.PI * 2 - 1e-6) {
        return <circle key={s.id} cx={r} cy={r} r={(R + inner) / 2} stroke={s.color} strokeWidth={R - inner} fill="none" {...common} />;
      }
      const large = da > Math.PI ? 1 : 0;
      const p = (rad: number, ang: number) => `${r + rad * Math.cos(ang)},${r + rad * Math.sin(ang)}`;
      const d = `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(inner, a1)} A${inner},${inner} 0 ${large} 0 ${p(inner, a0)} Z`;
      return <path key={s.id} d={d} fill={s.color} stroke="var(--bg)" strokeWidth={1.5} {...common} />;
    });
  const hs = slices.find((s) => s.id === hot && s.value > 0);
  const mid = hs
    ? { label: hs.label, value: money(hs.value), sub: total ? `${Math.round((hs.value / total) * 100)}% of total` : '' }
    : center ? { ...center, sub: '' } : null;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pie" onMouseLeave={() => setHot(null)}>
      {total > 0 ? arcs : <circle cx={r} cy={r} r={(r + inner) / 2} stroke="var(--line)" strokeWidth={r - inner} fill="none" />}
      {mid && (
        <g pointerEvents="none">
          <text x={r} y={r - (mid.sub ? 12 : 4)} textAnchor="middle" className="pie-c-label">{mid.label.length > 22 ? `${mid.label.slice(0, 21)}…` : mid.label}</text>
          <text x={r} y={r + (mid.sub ? 8 : 16)} textAnchor="middle" className="pie-c-value">{mid.value}</text>
          {mid.sub && <text x={r} y={r + 26} textAnchor="middle" className="pie-c-label">{mid.sub}</text>}
        </g>
      )}
    </svg>
  );
}
