import { useCallback, useMemo, useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { Category, CategoryKind } from '../types';
import { newId, useVault } from '../store';
import { PERIOD_SHORT } from '../logic/dates';
import { money } from '../logic/format';
import { PageHead, Section } from '../components/ui';
import { CatIcon } from '../components/CatIcon';
import { CategoryDrawer } from '../components/CategoryDrawer';
import { blankCategory } from '../components/CategoryEditor';

const SECTIONS: { title: string; kind: CategoryKind; bucket?: boolean; empty: string }[] = [
  { title: 'Income', kind: 'income', empty: 'No income categories yet.' },
  { title: 'Spending', kind: 'expense', bucket: false, empty: 'No spending categories yet.' },
  { title: 'Buckets', kind: 'expense', bucket: true, empty: 'No buckets yet.' },
  { title: 'Saving', kind: 'saving', empty: 'No saving categories yet.' },
];

/** Every category in one place: tap one to rename it, change its icon, color, group, budget or kind. */
export function Categories() {
  const { data } = useVault();
  const [edit, setEdit] = useState<Category | null>(null);
  const close = useCallback(() => setEdit(null), []);
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of data.transactions) if (t.categoryId) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
    return m;
  }, [data.transactions]);

  const amountText = (c: Category) => {
    if (!c.amount) return c.kind === 'expense' ? 'no budget' : '';
    if (c.isBucket) return `${money(c.amount)} a year`;
    return `${money(c.amount)} ${PERIOD_SHORT[c.period]}`;
  };

  return (
    <>
      <PageHead title="Categories" right={
        <button className="btn" onClick={() => setEdit(blankCategory(newId('cat'), 'expense'))}><Plus size={15} /> New category</button>
      } />
      {SECTIONS.map((s) => {
        const list = data.categories.filter((c) => c.kind === s.kind && (s.bucket === undefined || !!c.isBucket === s.bucket));
        return (
          <Section key={s.title} title={`${s.title} · ${list.length}`} right={
            <button className="btn ghost small" onClick={() => setEdit(blankCategory(newId('cat'), s.kind, !!s.bucket))}><Plus size={13} /> Add</button>
          }>
            {list.length ? (
              <table className="plain cat-list">
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id} className="click" onClick={() => setEdit(c)}>
                      <td className="cat-list-name"><CatIcon icon={c.icon} color={c.color} />{c.name}</td>
                      <td className="muted small cat-list-group">{s.kind === 'expense' && !s.bucket ? c.group : ''}</td>
                      <td className="muted small right nowrap">{amountText(c)}</td>
                      <td className="muted small right nowrap cat-list-count">{used.get(c.id) ?? 0} txns</td>
                      <td className="tx-edit"><ChevronRight size={16} className="muted" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="muted small">{s.empty}</p>}
          </Section>
        );
      })}
      <CategoryDrawer cat={edit} onClose={close} />
    </>
  );
}
