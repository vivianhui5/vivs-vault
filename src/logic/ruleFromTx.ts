import type { Rule, RuleAction, Transaction } from '../types';
import { newId } from '../store';

/** A new rule that repeats everything set on this transaction. */
export function ruleFromTx(t: Transaction): Rule {
  const key = t.rawName.replace(/[#*]?\d[\d\s]*$/, '').replace(/\s+\d+$/, '').trim();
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
}
