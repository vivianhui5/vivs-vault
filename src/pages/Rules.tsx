import { useState } from 'react';
import type { ActionType, Condition, ConditionField, Rule, RuleAction } from '../types';
import { newId, useVault } from '../store';
import { ACTION_HAS_VALUE, ACTION_LABEL, countMatches, ruleMatches } from '../logic/rules';
import { Check, Empty, PageHead } from '../components/ui';
import { CategoryPicker } from '../components/CategoryPicker';
import { TxTable } from '../components/TxTable';

const FIELD_LABEL: Record<ConditionField, string> = { description: 'Bank description', name: 'Name', amount: 'Amount', account: 'Account', direction: 'Direction' };
const OPS: Record<ConditionField, Condition['op'][]> = { description: ['contains', 'is'], name: ['contains', 'is'], amount: ['over', 'under', 'is'], account: ['is'], direction: ['is'] };

function summary(r: Rule, catName: (id?: string) => string, acctName: (id: string) => string): string {
  const when = r.conditions.map((c) => {
    if (c.field === 'account') return `account is ${acctName(c.value)}`;
    if (c.field === 'direction') return c.value === 'in' ? 'money in' : 'money out';
    if (c.field === 'amount') return `amount ${c.op} $${c.value}`;
    return `${c.field === 'description' ? 'description' : 'name'} ${c.op} “${c.value}”`;
  }).join(' and ');
  const then = r.actions.map((a) => (a.type === 'setCategory' ? `→ ${catName(a.value)}` : a.type === 'rename' ? `rename “${a.value}”` : a.type === 'split' ? `split ÷${a.value}` : ACTION_LABEL[a.type].toLowerCase())).join(', ');
  return `${when}  ·  ${then}`;
}

export function Rules({ from }: { from?: string }) {
  const { data, dispatch } = useVault();
  const [edit, setEdit] = useState<Rule | null>(() => {
    const t = from ? data.transactions.find((x) => x.id === from) : undefined;
    if (!t) return null;
    const key = t.rawName.replace(/[#*]?\d[\d\s]*$/, '').replace(/\s+\d+$/, '').trim();
    // Start from everything set on this transaction, so the rule repeats it.
    const actions: RuleAction[] = [];
    if (t.name !== t.rawName) actions.push({ type: 'rename', value: t.name });
    if (t.categoryId) actions.push({ type: 'setCategory', value: t.categoryId });
    if (t.splitWith) actions.push({ type: 'split', value: String(t.splitWith) });
    if (t.ignoreBudget) actions.push({ type: 'ignoreBudget' });
    if (t.reimbursement) actions.push({ type: 'reimbursement' });
    if (t.transfer) actions.push({ type: 'transfer' });
    if (t.hidden) actions.push({ type: 'hide' });
    for (const tag of t.tags ?? []) actions.push({ type: 'addTag', value: tag });
    return { id: newId('r'), name: t.name, enabled: true, conditions: [{ field: 'description', op: 'contains', value: key }], actions: actions.length ? actions : [{ type: 'setCategory', value: '' }] };
  });
  const [applied, setApplied] = useState<string | null>(null);
  const catName = (id?: string) => data.categories.find((c) => c.id === id)?.name ?? '—';
  const acctName = (id: string) => { const a = data.accounts.find((x) => x.id === id); return a ? (a.isParent ? 'Parents' : `${a.institution} ··${a.mask}`) : id; };

  return (
    <>
      <PageHead title="Rules" right={<button className="btn" onClick={() => setEdit({ id: newId('r'), name: '', enabled: true, conditions: [{ field: 'description', op: 'contains', value: '' }], actions: [{ type: 'setCategory', value: '' }] })}>New rule</button>} />
      <p className="muted lede">Rules run top to bottom on every new transaction. Anything you edit by hand stays as you set it.</p>
      <div className={`split-view wide ${edit ? 'open' : ''}`}>
        <table className="plain rules">
          <tbody>
            {data.rules.map((r, i) => (
              <tr key={r.id} className={`click ${edit?.id === r.id ? 'sel' : ''} ${r.enabled ? '' : 'off'}`} onClick={() => setEdit(r)}>
                <td className="num muted">{i + 1}</td>
                <td onClick={(e) => e.stopPropagation()}><Check checked={r.enabled} onChange={(v) => dispatch({ type: 'saveRule', rule: { ...r, enabled: v } })} label="" /></td>
                <td><div>{r.name}</div><div className="tx-sub">{summary(r, catName, acctName)}</div></td>
                <td className="num muted right">{countMatches(r, data.transactions, data.accounts)}</td>
                <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                  <button className="icon" onClick={() => dispatch({ type: 'moveRule', id: r.id, dir: -1 })} aria-label="Move up">↑</button>
                  <button className="icon" onClick={() => dispatch({ type: 'moveRule', id: r.id, dir: 1 })} aria-label="Move down">↓</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {edit && <RuleEditor key={edit.id} rule={edit} onClose={() => setEdit(null)} onApplied={(n) => setApplied(n)} />}
      </div>
      {applied && <div className="toast" onAnimationEnd={() => setApplied(null)}>{applied}</div>}
    </>
  );
}

function RuleEditor({ rule, onClose, onApplied }: { rule: Rule; onClose: () => void; onApplied: (msg: string) => void }) {
  const { data, dispatch } = useVault();
  const [r, setR] = useState<Rule>(rule);
  const isNew = !data.rules.some((x) => x.id === rule.id);
  const matches = data.transactions.filter((t) => ruleMatches(r, t, data.accounts));
  const setCond = (i: number, p: Partial<Condition>) => setR({ ...r, conditions: r.conditions.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const setAct = (i: number, p: Partial<RuleAction>) => setR({ ...r, actions: r.actions.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const valid = r.conditions.length > 0 && r.conditions.every((c) => c.value.trim()) && r.actions.length > 0 && r.actions.every((a) => !ACTION_HAS_VALUE[a.type] || (a.value ?? '').trim());
  const save = () => dispatch({ type: 'saveRule', rule: { ...r, name: r.name.trim() || 'Untitled rule' } });

  return (
    <aside className="detail rule-editor">
      <div className="detail-head">
        <input className="title-in" placeholder="Rule name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} />
        <button className="icon" onClick={onClose} aria-label="Close">×</button>
      </div>

      <h4>When</h4>
      {r.conditions.map((c, i) => (
        <div className="row cond" key={i}>
          <select value={c.field} onChange={(e) => { const field = e.target.value as ConditionField; setCond(i, { field, op: OPS[field][0], value: field === 'direction' ? 'out' : field === 'account' ? data.accounts[0].id : '' }); }}>
            {(Object.keys(FIELD_LABEL) as ConditionField[]).map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
          </select>
          {OPS[c.field].length > 1 ? (
            <select value={c.op} onChange={(e) => setCond(i, { op: e.target.value as Condition['op'] })}>
              {OPS[c.field].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : <span className="muted op">is</span>}
          {c.field === 'account' ? (
            <select value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}>
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.isParent ? 'Parents' : a.institution} ··{a.mask}</option>)}
            </select>
          ) : c.field === 'direction' ? (
            <select value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}>
              <option value="out">money out</option><option value="in">money in</option>
            </select>
          ) : (
            <input className={c.field === 'amount' ? 'num' : ''} placeholder={c.field === 'amount' ? '0.00' : 'text, or a, b, c'} value={c.value} onChange={(e) => setCond(i, { value: e.target.value })} />
          )}
          <button className="icon" onClick={() => setR({ ...r, conditions: r.conditions.filter((_, j) => j !== i) })} aria-label="Remove">×</button>
        </div>
      ))}
      <button className="btn ghost small" onClick={() => setR({ ...r, conditions: [...r.conditions, { field: 'amount', op: 'over', value: '' }] })}>+ Condition</button>

      <h4>Then</h4>
      {r.actions.map((a, i) => (
        <div className="row cond act" key={i}>
          <select value={a.type} onChange={(e) => setAct(i, { type: e.target.value as ActionType, value: e.target.value === 'split' ? '2' : '' })}>
            {(Object.keys(ACTION_LABEL) as ActionType[]).map((t) => <option key={t} value={t}>{ACTION_LABEL[t]}</option>)}
          </select>
          {a.type === 'setCategory' ? (
            <CategoryPicker categories={data.categories} value={a.value || null} onChange={(id) => setAct(i, { value: id ?? '' })} allowNone={false} newKind="expense" />
          ) : a.type === 'split' ? (
            <span className="row"><input className="num narrow" type="number" min={2} value={a.value ?? '2'} onChange={(e) => setAct(i, { value: e.target.value })} /><span className="muted">people</span></span>
          ) : ACTION_HAS_VALUE[a.type] ? (
            <input value={a.value ?? ''} placeholder={a.type === 'addTag' ? 'tag' : ''} onChange={(e) => setAct(i, { value: e.target.value })} />
          ) : <span />}
          <button className="icon" onClick={() => setR({ ...r, actions: r.actions.filter((_, j) => j !== i) })} aria-label="Remove">×</button>
        </div>
      ))}
      <button className="btn ghost small" onClick={() => setR({ ...r, actions: [...r.actions, { type: 'addTag', value: '' }] })}>+ Action</button>

      <div className="row actions">
        <button className="btn primary" disabled={!valid} onClick={() => { save(); onClose(); }}>Save</button>
        <button className="btn" disabled={!valid} onClick={() => { save(); dispatch({ type: 'applyRules' }); onApplied(`Applied to ${matches.length} past transactions`); onClose(); }}>Save & apply to past</button>
        {!isNew && <button className="btn ghost danger" onClick={() => { dispatch({ type: 'deleteRule', id: r.id }); onClose(); }}>Delete</button>}
      </div>

      <h4>Matches <span className="num muted">{matches.length}</span></h4>
      {matches.length ? <TxTable rows={matches.slice(0, 12)} compact /> : <Empty>No transactions match yet.</Empty>}
    </aside>
  );
}
