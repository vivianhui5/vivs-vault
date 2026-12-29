import { useEffect, useMemo, useRef, useState } from 'react';
import { DynamicIcon, iconNames } from 'lucide-react/dynamic';
import type { IconName } from 'lucide-react/dynamic';
import type { Category } from '../types';
import { PALETTE } from '../data/seed';
import { CatIcon } from './CatIcon';

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const on = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', on);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', on); document.removeEventListener('keydown', esc); };
  }, [open, close]);
  return ref;
}

/** Dropdown of categories with their icon, grouped. */
export function CategoryPicker({ categories, value, onChange, allowNone = true }: { categories: Category[]; value: string | null; onChange: (id: string | null) => void; allowNone?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const cur = categories.find((c) => c.id === value);
  const groups = [...new Set(categories.map((c) => c.group))];
  const pick = (id: string | null) => { onChange(id); setOpen(false); };
  return (
    <div className="cpick" ref={ref}>
      <button type="button" className="cpick-btn" onClick={() => setOpen(!open)}>
        {cur && cur.color !== 'transparent' ? <CatIcon icon={cur.icon} color={cur.color} size={20} /> : <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} />}
        <span>{cur?.name ?? 'Uncategorized'}</span>
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="cpick-menu">
          {allowNone && (
            <button type="button" className="cpick-item" onClick={() => pick(null)}>
              <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} /> Uncategorized
            </button>
          )}
          {groups.map((g) => (
            <div key={g}>
              <div className="cpick-group">{g}</div>
              {categories.filter((c) => c.group === g).map((c) => (
                <button type="button" key={c.id} className={`cpick-item ${c.id === value ? 'on' : ''}`} onClick={() => pick(c.id)}>
                  {c.color === 'transparent' ? <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} /> : <CatIcon icon={c.icon} color={c.color} size={20} />} {c.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Themed swatches plus a color wheel for any other color. */
export function ColorSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const custom = !PALETTE.some((c) => c.toLowerCase() === value.toLowerCase());
  return (
    <div className="swatches">
      {PALETTE.map((c) => (
        <button type="button" key={c} className={`sw ${c.toLowerCase() === value.toLowerCase() ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />
      ))}
      <label className={`sw wheel ${custom ? 'on' : ''}`} title="Any color" style={custom ? { boxShadow: `inset 0 0 0 5px ${value}` } : undefined}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Pick any color" />
      </label>
    </div>
  );
}

const SUGGESTED: IconName[] = [
  'shopping-basket', 'utensils', 'coffee', 'cup-soda', 'croissant', 'pizza', 'ice-cream-cone', 'cake',
  'house', 'sofa', 'lamp', 'zap', 'wifi', 'smartphone', 'car', 'bus', 'train-front', 'fuel',
  'plane', 'luggage', 'hotel', 'tent', 'mountain', 'ferris-wheel', 'music', 'headphones', 'ticket', 'film',
  'popcorn', 'gamepad-2', 'book-open', 'palette', 'camera', 'volleyball', 'dumbbell', 'bike',
  'heart-pulse', 'pill', 'stethoscope', 'brush', 'scissors', 'gem', 'shirt', 'shopping-bag', 'gift', 'tv',
  'paw-print', 'cat', 'dog', 'flower-2', 'leaf', 'baby', 'heart-handshake', 'graduation-cap',
  'briefcase', 'piggy-bank', 'coins', 'wallet', 'landmark', 'sprout', 'trending-up', 'sparkles', 'star', 'moon',
];

/** Search the icon library and pick one. */
export function IconPicker({ value, color, onChange }: { value?: string; color: string; onChange: (icon: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useClickAway(open, () => setOpen(false));
  const list = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, '-');
    if (!s) return SUGGESTED;
    return iconNames.filter((n) => n.includes(s)).slice(0, 96);
  }, [q]);
  return (
    <div className="cpick" ref={ref}>
      <button type="button" className="cpick-btn" onClick={() => setOpen(!open)}>
        <CatIcon icon={value} color={color} size={22} />
        <span className="mono small">{value ?? 'Choose an icon'}</span>
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="cpick-menu icon-menu">
          <input autoFocus className="icon-search" placeholder="Search icons: dog, tea, gym…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="icon-grid">
            {list.map((n) => (
              <button type="button" key={n} title={n} className={`icon-cell ${n === value ? 'on' : ''}`} onClick={() => { onChange(n); setOpen(false); setQ(''); }}>
                <DynamicIcon name={n} size={18} strokeWidth={1.8} />
              </button>
            ))}
          </div>
          {!list.length && <div className="muted small" style={{ padding: 10 }}>No icons match.</div>}
        </div>
      )}
    </div>
  );
}
