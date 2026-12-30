import type { Transaction } from '../types';
import { EllipsisVertical } from 'lucide-react';
import { CatIcon } from './CatIcon';
import { useVault } from '../store';
import { useOpenTx } from './TxDrawer';
import { shortDate } from '../logic/dates';
import { signed } from '../logic/format';
import { Chip } from './ui';
import { CategoryPicker } from './CategoryPicker';

/** Transfers and card payments move your own money around, so they get a quiet label instead of a category. */
export const TRANSFER_COLOR = '#E6E1EC';

export function cardLabel(acct?: { institution: string; name: string; mask: string; isParent?: boolean }): string {
  if (!acct) return '';
  if (acct.isParent) return acct.mask ? `Parents ··${acct.mask}` : acct.name;
  if (!acct.mask) return acct.name;
  const short: Record<string, string> = { 'Bank of America': 'BofA', 'Capital One': 'Cap One', 'Charles Schwab': 'Schwab' };
  return `${short[acct.institution] ?? acct.institution} ${acct.name.split(' ')[0]} ··${acct.mask}`;
}

export function TxFlags({ t }: { t: Transaction }) {
  return (
    <>
      {t.pending && <Chip tone="muted">Pending</Chip>}
      {t.splitShare != null && <Chip>Split</Chip>}
      {t.ignoreBudget && <Chip tone="muted">No budget</Chip>}
      {t.reimbursement && <Chip>Reimb.</Chip>}
      {t.hidden && <Chip tone="muted">Hidden</Chip>}
      {t.tags?.map((g) => <Chip key={g}>#{g}</Chip>)}
    </>
  );
}

export function TxTable({ rows, selected, onSelect, compact }: { rows: Transaction[]; selected?: string | null; onSelect?: (id: string) => void; compact?: boolean }) {
  const { data, dispatch } = useVault();
  const openTx = useOpenTx();
  const select = onSelect ?? openTx;
  return (
    <table className={`tx ${compact ? 'compact' : ''}`}>
      <tbody>
        {rows.map((t) => {
          const cat = data.categories.find((c) => c.id === t.categoryId);
          const acct = data.accounts.find((a) => a.id === t.accountId);
          return (
            <tr key={t.id} className={selected === t.id ? 'sel' : ''}>
              <td className="tx-date num">{shortDate(t.date)}</td>
              <td className="tx-name">
                <div title={t.name}>{t.name}</div>
                {!compact && <div className="tx-sub">{cardLabel(acct)}</div>}
              </td>
              {compact && <td className="tx-card">{cardLabel(acct)}</td>}
              <td className="tx-cat">
                {/* Click the category to change just that; picking one on a transfer makes it count again. */}
                <CategoryPicker inline categories={data.categories} value={t.categoryId} newKind={t.amount > 0 ? 'income' : 'expense'}
                  onChange={(id) => dispatch({ type: 'updateTx', id: t.id, patch: t.transfer ? { categoryId: id, transfer: false } : { categoryId: id } })}
                  display={t.transfer
                    ? <span className="muted"><CatIcon icon="arrow-left-right" color={TRANSFER_COLOR} />Transfer</span>
                    : cat ? <span><CatIcon icon={cat.icon} color={cat.color} />{cat.name}</span> : <span className="muted">Uncategorized</span>} />
              </td>
              {!compact && <td className="tx-flags"><TxFlags t={t} /></td>}
              <td className={`tx-amt num ${t.amount > 0 ? 'pos' : ''}`}>
                {signed(t.amount)}
                {t.splitShare != null && <div className="tx-sub num">you {signed(-t.splitShare).replace('−', '')}</div>}
              </td>
              <td className="tx-edit">
                <button className="edit-btn" title="Edit transaction" aria-label={`Edit ${t.name}`}
                  onClick={(e) => { e.stopPropagation(); select(t.id); }}>
                  <EllipsisVertical size={18} strokeWidth={2} />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
