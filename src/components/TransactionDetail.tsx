import { useCallback, useState } from 'react';
import type { Transaction } from '../types';
import { useVault } from '../store';
import { shortDate } from '../logic/dates';
import { money2, signed } from '../logic/format';
import { CategoryPicker } from './CategoryPicker';
import { Check, Segmented } from './ui';
import { isParent } from '../logic/selectors';
import { cardLabel, TRANSFER_COLOR } from './TxTable';
import { CatIcon } from './CatIcon';
import { RuleModal } from './RuleModal';
import { ChevronRight } from 'lucide-react';

export function TransactionDetail({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  // key on tx.id from the parent so drafts reset when switching rows
  const { data, dispatch } = useVault();
  // Edits stay in a draft until Save; Cancel or closing discards them.
  const [d, setD] = useState<Transaction>(tx);
  const set = (patch: Partial<Transaction>) => setD((cur) => ({ ...cur, ...patch }));
  const [name, setName] = useState(tx.name);
  const [note, setNote] = useState(tx.note ?? '');
  const [share, setShare] = useState(tx.splitShare != null ? String(tx.splitShare) : '');
  const [tag, setTag] = useState('');
  const [ruleFrom, setRuleFrom] = useState<Transaction | null>(null);
  const [more, setMore] = useState(false);
  const closeRule = useCallback(() => setRuleFrom(null), []);
  const acct = data.accounts.find((a) => a.id === tx.accountId);
  const out = tx.amount < 0;

  const total = Math.abs(tx.amount);
  const mode: 'none' | 'equal' | 'custom' = d.splitShare == null ? 'none' : d.splitWith ? 'equal' : 'custom';
  const people = d.splitWith ?? 2;
  const evenly = (n: number) => {
    const k = Math.max(2, Math.min(20, n));
    const v = Math.round((total / k) * 100) / 100;
    setShare(String(v));
    set({ splitShare: v, splitWith: k });
  };
  const setMode = (m: 'none' | 'equal' | 'custom') => {
    if (m === 'none') { setShare(''); set({ splitShare: undefined, splitWith: undefined }); }
    else if (m === 'equal') evenly(people);
    else set({ splitShare: d.splitShare ?? Math.round((total / 2) * 100) / 100, splitWith: undefined });
  };
  const counted = d.splitShare ?? total;
  const cat = data.categories.find((c) => c.id === d.categoryId);
  const final: Transaction = { ...d, name: name.trim() || tx.name, note: note.trim() || undefined };
  const keys = ['name', 'categoryId', 'splitShare', 'splitWith', 'ignoreBudget', 'reimbursement', 'transfer', 'hidden', 'note', 'tags'] as const;
  const patch: Partial<Transaction> = {};
  for (const k of keys) if (JSON.stringify(final[k]) !== JSON.stringify(tx[k])) Object.assign(patch, { [k]: final[k] });
  const dirty = Object.keys(patch).length > 0;
  const save = () => { if (dirty) dispatch({ type: 'updateTx', id: tx.id, patch }); onClose(); };
  // What's already set under "More options", so it's visible while folded away.
  const extras = [
    d.splitShare != null && 'split', d.ignoreBudget && 'ignored from budget', d.reimbursement && 'reimbursement',
    d.hidden && 'hidden', note.trim() && 'note', d.tags?.length && `${d.tags.length} tag${d.tags.length === 1 ? '' : 's'}`,
  ].filter(Boolean) as string[];
  const budgetOff = d.ignoreBudget || isParent(d, data.accounts);

  return (
    <aside className="detail">
      <div className="detail-head">
        <div>
          <div className="detail-amt num">{signed(tx.amount)}</div>
          <div className="muted small">{shortDate(tx.date)} · {cardLabel(acct)}{tx.pending ? ' · pending' : ''}{tx.manual ? ' · added by hand' : ''}</div>
        </div>
        <button className="icon" onClick={onClose} aria-label="Close">×</button>
      </div>

      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
        {!tx.manual && <small className="muted mono">{tx.rawName}</small>}
      </label>

      {d.transfer ? (
        <div className="field">
          <span>Category</span>
          <div className="transfer-note">
            <CatIcon icon="arrow-left-right" color={TRANSFER_COLOR} size={20} />
            <div>
              <div>Transfer</div>
              <div className="muted small">Money moving between your own accounts, or a card payment. It doesn’t count as spending or income, so it needs no category.</div>
              <button type="button" className="linkish small" onClick={() => set({ transfer: false })}>Not a transfer? Pick a category</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="field">
          <span>Category</span>
          <CategoryPicker categories={data.categories} value={d.categoryId} onChange={(id) => set({ categoryId: id })} newKind={tx.amount > 0 ? 'income' : 'expense'} />
        </div>
      )}

      <button type="button" className="more-toggle" onClick={() => setMore(!more)} aria-expanded={more}>
        <ChevronRight size={15} className={`chev ${more ? 'open' : ''}`} />
        More options
        {!more && extras.length > 0 && <span className="muted small"> · {extras.join(', ')}</span>}
      </button>
      {more && <>
        {out && (
          <div className="field split">
            <span>Split</span>
            <Segmented value={mode} onChange={setMode} options={[{ value: 'none', label: 'Just me' }, { value: 'equal', label: 'Split evenly' }, { value: 'custom', label: 'My share' }]} />
            {mode === 'equal' && (
              <div className="row split-row">
                <span className="muted small">People, including you</span>
                <div className="stepper">
                  <button className="icon" onClick={() => evenly(people - 1)} aria-label="Fewer people" disabled={people <= 2}>−</button>
                  <span className="num">{people}</span>
                  <button className="icon" onClick={() => evenly(people + 1)} aria-label="More people">+</button>
                </div>
              </div>
            )}
            {mode === 'custom' && (
              <div className="row split-row">
                <span className="muted small">Your share</span>
                <input className="num share-in" inputMode="decimal" value={share}
                  onChange={(e) => setShare(e.target.value)}
                  onBlur={() => {
                    const v = Number(share.replace(/[$,]/g, ''));
                    if (share.trim() === '' || Number.isNaN(v)) { setShare(String(d.splitShare ?? '')); return; }
                    const c = Math.max(0, Math.min(v, total));
                    setShare(String(c)); set({ splitShare: c, splitWith: undefined });
                  }} />
              </div>
            )}
            <div className="split-sum">
              <span className="num">{money2(counted)}</span>
              {mode !== 'none' && <span className="muted"> of {money2(total)}</span>}
              <div className="muted small">
                {budgetOff
                  ? `Counts toward spending only${d.ignoreBudget ? ' · ignored from budget' : ' · parents’ card'}.`
                  : `Counts toward ${cat ? cat.name : 'spending'}${cat?.amount ? ' budget' : ''} and spending.`}
                {mode !== 'none' && ' Money friends send back can be marked as a reimbursement; it won’t change anything.'}
              </div>
            </div>
          </div>
        )}

        <div className="checks">
          <Check checked={!!d.ignoreBudget} onChange={(v) => set({ ignoreBudget: v })} label="Ignore from budget" />
          {!out && <Check checked={!!d.reimbursement} onChange={(v) => set({ reimbursement: v })} label="Reimbursement" />}
          <Check checked={!!d.transfer} onChange={(v) => set({ transfer: v })} label="Transfer / card payment" />
          <Check checked={!!d.hidden} onChange={(v) => set({ hidden: v })} label="Hide" />
        </div>

        <label className="field">
          <span>Note</span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>

        <div className="field">
          <span>Tags</span>
          <div className="row wrap">
            {d.tags?.map((g) => (
              <button key={g} className="chip removable" onClick={() => set({ tags: d.tags!.filter((x) => x !== g) })}>#{g} ×</button>
            ))}
            <input className="tag-in" placeholder="add tag" value={tag} onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tag.trim()) {
                  set({ tags: [...new Set([...(d.tags ?? []), tag.trim().replace(/^#/, '')])] });
                  setTag('');
                }
              }} />
          </div>
        </div>

        <button
          className="btn ghost"
          onClick={() => {
            // Keep what you just changed, so the new rule starts from it.
            if (dirty) dispatch({ type: 'updateTx', id: tx.id, patch });
            setRuleFrom({ ...tx, ...patch });
          }}
        >
          {dirty ? 'Save & create rule from this' : 'Create rule from this'}
        </button>
        {ruleFrom && <RuleModal tx={ruleFrom} onClose={closeRule} />}
        {tx.manual && (
          <button className="btn ghost danger" onClick={() => {
            if (window.confirm(`Delete “${tx.name}”? You added it by hand, so it can’t be synced back.`)) { dispatch({ type: 'removeTx', id: tx.id }); onClose(); }
          }}>Delete transaction</button>
        )}
      </>}

      <div className="detail-foot">
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save} disabled={!dirty}>Save</button>
      </div>
    </aside>
  );
}
