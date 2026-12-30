import { useState } from 'react';
import type { Category, CategoryKind, Period } from '../types';
import { useVault } from '../store';
import { PERIOD_LABEL } from '../logic/dates';
import { Check, Segmented } from './ui';
import { ColorSwatches, IconPicker } from './CategoryPicker';

export function CategoryEditor({ cat, onClose }: { cat: Category; onClose: () => void }) {
  const { data, dispatch } = useVault();
  const [d, setD] = useState<Category>(cat);
  const isNew = !data.categories.some((c) => c.id === cat.id);
  const used = data.transactions.filter((t) => t.categoryId === cat.id).length;
  const groups = [...new Set(data.categories.filter((c) => c.kind === d.kind).map((c) => c.group))];
  const up = (p: Partial<Category>) => setD({ ...d, ...p });
  const anchored = d.period === 'weekly' || d.period === 'biweekly';

  return (
    <aside className="detail">
      <div className="detail-head">
        <h3>{isNew ? 'New category' : 'Edit category'}</h3>
        <button className="icon" onClick={onClose} aria-label="Close">×</button>
      </div>
      <label className="field"><span>Name</span><input value={d.name} onChange={(e) => up({ name: e.target.value })} autoFocus={isNew} /></label>
      <div className="field">
        <span>Type</span>
        <Segmented<CategoryKind> value={d.kind} onChange={(kind) => up({ kind, isBucket: kind === 'expense' ? d.isBucket : false })} options={[{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }, { value: 'saving', label: 'Saving' }]} />
      </div>
      <label className="field">
        <span>Group</span>
        <input list="groups" value={d.group} onChange={(e) => up({ group: e.target.value })} />
        <datalist id="groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      </label>
      <div className="field"><span>Icon</span><IconPicker value={d.icon} color={d.color} onChange={(icon) => up({ icon })} /></div>
      <div className="field"><span>Color</span><ColorSwatches value={d.color} onChange={(color) => up({ color })} /></div>
      {d.kind === 'expense' && (
        <Check checked={d.isBucket} onChange={(v) => up({ isBucket: v, period: v ? 'yearly' : d.period, group: v ? 'Buckets' : d.group === 'Buckets' ? 'Other' : d.group })} label="Bucket (yearly, big one-off spending)" />
      )}
      <label className="field">
        <span>{d.kind === 'income' ? 'Expected amount' : d.isBucket ? 'Yearly goal' : 'Budget'}</span>
        <input className="num" inputMode="decimal" placeholder="none" value={d.amount ?? ''} onChange={(e) => up({ amount: e.target.value === '' ? null : Number(e.target.value.replace(/[$,]/g, '')) || 0 })} />
      </label>
      {d.kind === 'income' && (
        <Check checked={!!d.paycheck} onChange={(v) => up({ paycheck: v || undefined })} label="Paycheck (taxes are estimated from take-home on Income → Taxes)" />
      )}
      {!d.isBucket && (
        <div className="field">
          <span>Resets</span>
          <select value={d.period} onChange={(e) => up({ period: e.target.value as Period })}>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
          </select>
        </div>
      )}
      {anchored && !d.isBucket && (
        <label className="field"><span>Starting on</span><input type="date" value={d.periodStart ?? ''} onChange={(e) => up({ periodStart: e.target.value || undefined })} /><small className="muted">{d.kind === 'income' ? 'e.g. a payday' : 'Weeks start on Sunday'}</small></label>
      )}
      {d.kind === 'expense' && !d.isBucket && <Check checked={d.rollover} onChange={(v) => up({ rollover: v })} label="Roll over what's left" />}
      <div className="row actions">
        <button className="btn primary" disabled={!d.name.trim()} onClick={() => { dispatch({ type: 'saveCategory', cat: { ...d, name: d.name.trim(), group: d.group.trim() || 'Other' } }); onClose(); }}>Save</button>
        {!isNew && (
          <button className="btn ghost danger" onClick={() => {
            if (confirm(`Delete ${cat.name}? ${used} transactions become uncategorized.`)) { dispatch({ type: 'deleteCategory', id: cat.id }); onClose(); }
          }}>Delete</button>
        )}
      </div>
    </aside>
  );
}

export function blankCategory(id: string, kind: CategoryKind, isBucket = false): Category {
  return { id, name: '', kind, group: isBucket ? 'Buckets' : kind === 'income' ? 'Income' : 'Other', color: '#A9D3F2', icon: isBucket ? 'star' : 'sparkles', amount: null, period: isBucket ? 'yearly' : 'monthly', rollover: false, isBucket };
}
