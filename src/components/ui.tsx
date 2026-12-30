import type { ReactNode } from 'react';

export function Section({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`section ${className ?? ''}`}>
      <header className="section-head">
        <h2>{title}</h2>
        {right}
      </header>
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: ReactNode; tone?: 'pos' | 'neg' }) {
  return (
    // The detail line stays out of the way: point at (or tap) the number to see it.
    <div className="stat" title={typeof sub === 'string' ? sub : undefined} tabIndex={sub ? 0 : undefined}>
      <div className="stat-label">{label}</div>
      <div className={`stat-value num ${tone ?? ''}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Bar({ pct, color, marker }: { pct: number; color?: string; marker?: number }) {
  const w = Math.max(0, Math.min(1, pct)) * 100;
  return (
    <div className="bar">
      <div className={`bar-fill ${pct > 1 ? 'over' : ''}`} style={{ width: `${w}%`, background: pct > 1 ? undefined : color }} />
      {marker != null && <div className="bar-marker" style={{ left: `${Math.min(1, marker) * 100}%` }} />}
    </div>
  );
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} />;
}

export function Chip({ children, tone }: { children: ReactNode; tone?: 'accent' | 'muted' | 'warn' }) {
  return <span className={`chip ${tone ?? ''}`}>{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="box" />
      {label}
    </label>
  );
}

export function PageHead({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      <div className="page-head-right">{right}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
