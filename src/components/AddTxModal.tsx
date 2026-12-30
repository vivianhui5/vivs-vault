import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Account, Transaction } from '../types';
import { newId, useVault } from '../store';
import { iso, today } from '../logic/dates';
import { applyRules } from '../logic/rules';
import { CategoryPicker } from './CategoryPicker';
import { Segmented } from './ui';
import { cardLabel } from './TxTable';

const CASH: Account = { id: 'manual-cash', institution: 'Cash', name: 'Cash', mask: '', type: 'checking', balance: 0, color: '#B9D7A8' };
/** Paid by your parents from an account you don't connect: counts the same as their card. */
const PARENTS: Account = { id: 'manual-parents', institution: 'Parents', name: 'Parents (other)', mask: '', type: 'credit', balance: 0, color: '#C9C1D3', isParent: true };
const MANUAL_ACCOUNTS = [CASH, PARENTS];

/** Add a transaction by hand: cash, a Venmo-balance payment, anything a bank didn't send. */
export function AddTxModal({ onClose, onAdded }: { onClose: () => void; onAdded: (id: string) => void }) {
  const { data, dispatch } = useVault();
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [date, setDate] = useState(iso(today()));
  const [accountId, setAccountId] = useState(CASH.id);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const accounts = [...MANUAL_ACCOUNTS, ...data.accounts.filter((a) => !MANUAL_ACCOUNTS.some((m) => m.id === a.id))];
  const save = () => {
    const n = Math.round(parseFloat(amount.replace(/[$,\s]/g, '')) * 100) / 100;
    if (!name.trim()) return setErr('Add a name, like “Farmers market”.');
    if (!Number.isFinite(n) || n <= 0) return setErr('Enter an amount above $0.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setErr('Pick a date.');
    const id = newId('manual');
    const base: Transaction = {
      id, date, accountId, rawName: name.trim(), name: name.trim(), amount: dir === 'out' ? -n : n,
      categoryId, manual: true, ...(note.trim() ? { note: note.trim() } : {}),
    };
    // Rules can fill in what you left blank; what you typed stays as you typed it.
    const ruled = applyRules(base, data.rules, accounts);
    const locked = ['name', ...(categoryId ? ['categoryId'] : []), ...(note.trim() ? ['note'] : [])];
    const tx: Transaction = { ...ruled, name: base.name, ...(categoryId ? { categoryId } : {}), locked };
    dispatch({ type: 'addTx', tx, account: MANUAL_ACCOUNTS.find((m) => m.id === accountId) });
    onAdded(id);
    onClose();
  };

  return createPortal(
    <div className="modal-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="modal add-tx" role="dialog" aria-modal="true" aria-label="Add a transaction" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="detail-head">
          <h3>Add a transaction</h3>
          <button type="button" className="icon" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="field">
          <Segmented value={dir} onChange={setDir} options={[{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }]} />
        </div>
        <div className="add-tx-row">
          <label className="field">
            <span>Amount</span>
            <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </label>
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Name</span>
          <input placeholder="Farmers market" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>Category</span>
          <CategoryPicker categories={data.categories} value={categoryId} onChange={setCategoryId} newKind={dir === 'in' ? 'income' : 'expense'} />
        </div>
        <label className="field">
          <span>Paid with</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{cardLabel(a)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Note</span>
          <input placeholder="Optional" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {err && <p className="login-error" role="alert">{err}</p>}
        <div className="detail-foot">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Add</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
