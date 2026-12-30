import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { DynamicIcon, iconNames } from 'lucide-react/dynamic';
import type { IconName } from 'lucide-react/dynamic';
import type { Category, CategoryKind } from '../types';
import { PALETTE } from '../data/seed';
import { newId, useVault } from '../store';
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

/** Searchable dropdown of categories with their icon, grouped. Pass `newKind` to allow adding a category right from the menu. */
/** `inline` draws a quiet, borderless trigger for table rows; `display` replaces what the trigger shows (e.g. Transfer). */
export function CategoryPicker({ categories, value, onChange, allowNone = true, newKind, inline, display }: { categories: Category[]; value: string | null; onChange: (id: string | null) => void; allowNone?: boolean; newKind?: CategoryKind; inline?: boolean; display?: ReactNode }) {
  const { dispatch } = useVault();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hi, setHi] = useState(0);
  const close = () => { setOpen(false); setQuery(''); setHi(0); };
  const ref = useClickAway(open, close);
  const cur = categories.find((c) => c.id === value);
  const pick = (id: string | null) => { onChange(id); close(); };

  const q = query.trim().toLowerCase();
  const shown = q ? categories.filter((c) => c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)) : categories;
  const noneShown = allowNone && (!q || 'uncategorized'.includes(q));
  const exact = categories.some((c) => c.name.toLowerCase() === q);
  const canCreate = !!newKind && !!q && !exact;
  // Keyboard order: Uncategorized, then categories in group order, then "Create".
  const groups = [...new Set(shown.map((c) => c.group))];
  const ordered = groups.flatMap((g) => shown.filter((c) => c.group === g));
  const options: (string | null | '__create')[] = [...(noneShown ? [null] : []), ...ordered.map((c) => c.id), ...(canCreate ? ['__create' as const] : [])];
  const active = options[Math.min(hi, options.length - 1)];

  const create = (raw: string) => {
    const name = raw.trim().slice(0, 40);
    if (!name || !newKind) return;
    const same = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (same) return pick(same.id);
    const used = new Set(categories.map((c) => c.color.toUpperCase()));
    const color = PALETTE.find((c) => !used.has(c.toUpperCase())) ?? PALETTE[categories.length % PALETTE.length];
    const cat: Category = { id: newId('cat'), name, kind: newKind, group: newKind === 'income' ? 'Income' : newKind === 'saving' ? 'Savings' : 'Other', color, icon: 'sparkles', amount: null, period: 'monthly', rollover: false, isBucket: false };
    dispatch({ type: 'saveCategory', cat });
    pick(cat.id);
  };
  const choose = (o: string | null | '__create' | undefined) => {
    if (o === undefined) return;
    if (o === '__create') create(query);
    else pick(o);
  };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, options.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
  };
  const cls = (o: string | null | '__create', on = false) => `cpick-item ${on ? 'on' : ''} ${o === active && (q || hi > 0) ? 'hi' : ''}`;

  return (
    <div className={`cpick ${inline ? 'inline' : ''}`} ref={ref} onClick={inline ? (e) => e.stopPropagation() : undefined}>
      <button type="button" className="cpick-btn" title={inline ? 'Change category' : undefined} onClick={() => (open ? close() : setOpen(true))}>
        {display ?? <>
          {cur && cur.color !== 'transparent' ? <CatIcon icon={cur.icon} color={cur.color} size={20} /> : <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} />}
          <span>{cur?.name ?? 'Uncategorized'}</span>
        </>}
        <span className="caret">▾</span>
      </button>
      {open && (
        <div className="cpick-menu">
          <div className="cpick-search">
            <input
              autoFocus
              placeholder={newKind ? 'Search or add a category' : 'Search categories'}
              value={query}
              maxLength={40}
              onChange={(e) => { setQuery(e.target.value); setHi(0); }}
              onKeyDown={onKey}
              aria-label="Search categories"
            />
          </div>
          {noneShown && (
            <button type="button" className={cls(null, value === null)} onClick={() => pick(null)}>
              <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} /> Uncategorized
            </button>
          )}
          {groups.map((g) => (
            <div key={g}>
              <div className="cpick-group">{g}</div>
              {shown.filter((c) => c.group === g).map((c) => (
                <button type="button" key={c.id} className={cls(c.id, c.id === value)} onClick={() => pick(c.id)}>
                  {c.color === 'transparent' ? <span className="swatch" style={{ borderColor: 'var(--line-strong)' }} /> : <CatIcon icon={c.icon} color={c.color} size={20} />} {c.name}
                </button>
              ))}
            </div>
          ))}
          {!options.length && <div className="muted small cpick-empty">No categories match.</div>}
          {canCreate && (
            <button type="button" className={`${cls('__create')} cpick-new`} onClick={() => create(query)}>
              <Plus size={16} /> Create “{query.trim()}”
            </button>
          )}
          {newKind && !q && (
            <div className="muted small cpick-empty">Type a name to add a new category.</div>
          )}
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
