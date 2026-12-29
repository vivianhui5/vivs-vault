import { money } from '../logic/format';

export interface Slice { id: string; label: string; value: number; color: string }

export function Pie({ slices, size = 240, center }: { slices: Slice[]; size?: number; center?: { label: string; value: string } }) {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = size / 2;
  const inner = r * 0.62;
  let a = -Math.PI / 2;
  const arcs = slices
    .filter((s) => s.value > 0)
    .map((s) => {
      const da = (s.value / total) * Math.PI * 2;
      const a0 = a;
      const a1 = a + da;
      a = a1;
      if (da >= Math.PI * 2 - 1e-6) {
        return <circle key={s.id} cx={r} cy={r} r={(r + inner) / 2} stroke={s.color} strokeWidth={r - inner} fill="none" />;
      }
      const large = da > Math.PI ? 1 : 0;
      const p = (rad: number, ang: number) => `${r + rad * Math.cos(ang)},${r + rad * Math.sin(ang)}`;
      const d = `M${p(r, a0)} A${r},${r} 0 ${large} 1 ${p(r, a1)} L${p(inner, a1)} A${inner},${inner} 0 ${large} 0 ${p(inner, a0)} Z`;
      return (
        <path key={s.id} d={d} fill={s.color} stroke="var(--bg)" strokeWidth={1.5}>
          <title>{`${s.label} ${money(s.value)}`}</title>
        </path>
      );
    });
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pie">
      {total > 0 ? arcs : <circle cx={r} cy={r} r={(r + inner) / 2} stroke="var(--line)" strokeWidth={r - inner} fill="none" />}
      {center && (
        <>
          <text x={r} y={r - 4} textAnchor="middle" className="pie-c-label">{center.label}</text>
          <text x={r} y={r + 16} textAnchor="middle" className="pie-c-value">{center.value}</text>
        </>
      )}
    </svg>
  );
}
