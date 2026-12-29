import { useEffect } from 'react';
import { EllipsisVertical } from 'lucide-react';
import type { Category } from '../types';
import { CategoryEditor } from './CategoryEditor';

/** The category editor as a side drawer, like the transaction one. */
export function CategoryDrawer({ cat, onClose }: { cat: Category | null; onClose: () => void }) {
  useEffect(() => {
    if (!cat) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    window.addEventListener('hashchange', onClose);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('hashchange', onClose); };
  }, [cat, onClose]);
  if (!cat) return null;
  return (
    <div className="drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <CategoryEditor key={cat.id} cat={cat} onClose={onClose} />
    </div>
  );
}

/** The ⋮ button that opens an editor; never triggers the row's own click. */
export function MoreButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="edit-btn" aria-label={label} title="Edit" onClick={(e) => { e.stopPropagation(); onClick(); }}>
      <EllipsisVertical size={18} strokeWidth={2} />
    </button>
  );
}
