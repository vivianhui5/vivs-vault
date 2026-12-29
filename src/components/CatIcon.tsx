import { DynamicIcon, iconNames } from 'lucide-react/dynamic';
import type { IconName } from 'lucide-react/dynamic';

const KNOWN = new Set<string>(iconNames);

export function isIcon(name?: string): name is IconName {
  return !!name && KNOWN.has(name);
}

/** A category's icon on a soft circle tinted with its color. */
export function CatIcon({ icon, color, size = 24 }: { icon?: string; color: string; size?: number }) {
  return (
    <span className="cat-icon" style={{ width: size, height: size, background: `color-mix(in srgb, ${color} 45%, white)` }}>
      <DynamicIcon name={isIcon(icon) ? icon : 'sparkles'} size={Math.round(size * 0.58)} strokeWidth={1.8} />
    </span>
  );
}
