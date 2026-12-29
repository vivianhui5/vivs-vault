import { useId } from 'react';
import { DynamicIcon } from 'lucide-react/dynamic';
import { isIcon } from './CatIcon';

const BODY = 'M18 14h40v6q8 5 8 15v48q0 8-8 8H18q-8 0-8-8V35q0-10 8-15z';

/** A jar whose fill shows what's left in a bucket. `fill` is 0..1 of the goal remaining. */
export function Jar({ fill, color, icon, width = 76 }: { fill: number; color: string; icon?: string; width?: number }) {
  const id = useId().replace(/:/g, '');
  const f = Math.max(0, Math.min(1, fill));
  const top = 22 + 69 * (1 - f);
  return (
    <span className="jar" style={{ width, height: (width * 96) / 76 }}>
      <svg viewBox="0 0 76 96" width="100%" height="100%" aria-hidden="true">
        <defs><clipPath id={id}><path d={BODY} /></clipPath></defs>
        <rect x="24" y="3" width="28" height="9" fill="var(--accent-soft)" stroke="var(--ink)" strokeWidth="1.3" />
        <path d={BODY} fill="var(--paper)" />
        <rect x="6" y={top} width="64" height="96" fill={`color-mix(in srgb, ${color} 70%, white)`} clipPath={`url(#${id})`} />
        <path d={`M10 ${top} q7 -3 14 0 t14 0 t14 0 t14 0`} fill="none" stroke={color} strokeWidth="1.3" clipPath={`url(#${id})`} />
        <path d={BODY} fill="none" stroke="var(--ink)" strokeWidth="1.3" />
        <path d="M17 34v20" stroke="var(--paper)" strokeWidth="2.5" strokeLinecap="round" opacity=".9" />
      </svg>
      <span className="jar-icon"><DynamicIcon name={isIcon(icon) ? icon : 'star'} size={Math.round(width * 0.26)} strokeWidth={1.7} /></span>
    </span>
  );
}
