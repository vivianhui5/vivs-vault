import type { CashFlow } from '../logic/selectors';
import { money } from '../logic/format';

interface Node { id: string; label: string; value: number; col: number; color: string }
interface Link { from: string; to: string; value: number; color: string }

const W = 900;
const COLS = [130, 340, 560, 750];
const NODE_W = 10;
const GAP = 14;

/** Cash-flow Sankey: income sources → income (and parents, beside it) → saving / spending / left over → categories. */
export function Sankey({ flow, height = 440 }: { flow: CashFlow; height?: number }) {
  const nodes: Node[] = [];
  const links: Link[] = [];
  const top = 8;

  for (const s of flow.income) nodes.push({ id: `in:${s.cat.id}`, label: s.cat.name, value: s.total, col: 0, color: s.cat.color });
  nodes.push({ id: 'income', label: flow.taxes > 0 ? 'Gross income' : 'Income', value: flow.totalIncome + flow.taxes, col: 1, color: '#F4A9C8' });
  for (const s of flow.income) links.push({ from: `in:${s.cat.id}`, to: 'income', value: s.total, color: s.cat.color });

  if (flow.taxes > 0) {
    nodes.push({ id: 'taxes', label: 'Taxes', value: flow.taxes, col: 2, color: '#C9C1D3' });
    links.push({ from: 'income', to: 'taxes', value: flow.taxes, color: '#C9C1D3' });
  }
  const saving = Math.min(flow.saving, flow.totalIncome);
  const spendFromIncome = Math.max(0, Math.min(flow.totalSpend, flow.totalIncome - saving));
  const leftOver = Math.max(0, flow.leftOver);
  if (saving > 0) {
    nodes.push({ id: 'saving', label: 'Investments', value: saving, col: 2, color: '#86CFB3' });
    links.push({ from: 'income', to: 'saving', value: saving, color: '#86CFB3' });
  }
  // Parents are a money source like income, so they sit in the income column and feed Spending.
  const spendNode: Node = { id: 'spend', label: 'Spending', value: 0, col: 2, color: '#C9B6F0' };
  if (flow.totalSpend > 0 || flow.totalParents > 0) {
    nodes.push(spendNode);
    if (spendFromIncome > 0) links.push({ from: 'income', to: 'spend', value: spendFromIncome, color: '#C9B6F0' });
  }
  if (leftOver > 0) {
    nodes.push({ id: 'left', label: 'Left over', value: leftOver, col: 2, color: '#F7E3A1' });
    links.push({ from: 'income', to: 'left', value: leftOver, color: '#F7E3A1' });
  }
  if (flow.totalParents > 0) {
    nodes.push({ id: 'parents', label: 'Parents', value: flow.totalParents, col: 1, color: '#E58BB5' });
    links.push({ from: 'parents', to: 'spend', value: flow.totalParents, color: '#E58BB5' });
  }

  // Categories: own + parents' spending merged, top 8 then "Everything else".
  const merged = new Map<string, { label: string; color: string; own: number; par: number }>();
  for (const c of flow.spending) merged.set(c.cat.id, { label: c.cat.name, color: c.cat.color, own: c.total, par: 0 });
  for (const c of flow.parents) {
    const e = merged.get(c.cat.id) ?? { label: c.cat.name, color: c.cat.color, own: 0, par: 0 };
    e.par += c.total;
    merged.set(c.cat.id, e);
  }
  const cats = [...merged.entries()].filter(([, e]) => e.own + e.par > 0).sort((a, b) => b[1].own + b[1].par - (a[1].own + a[1].par));
  const shown = cats.slice(0, 8);
  const rest = cats.slice(8);
  if (rest.length) {
    shown.push(['__rest', { label: 'Everything else', color: '#C9C1D3', own: rest.reduce((s, [, e]) => s + Math.max(0, e.own), 0), par: rest.reduce((s, [, e]) => s + e.par, 0) }]);
  }
  for (const [id, e] of shown) {
    const own = Math.max(0, e.own);
    nodes.push({ id: `c:${id}`, label: e.label, value: own + e.par, col: 3, color: e.color });
    if (own + e.par > 0) links.push({ from: 'spend', to: `c:${id}`, value: own + e.par, color: e.color });
  }
  // Spending is your own plus your parents'; big enough for everything flowing in and out of it.
  const flows = (dir: 'from' | 'to') => links.filter((l) => l[dir] === 'spend').reduce((s, l) => s + l.value, 0);
  spendNode.value = Math.max(flow.totalSpend + flow.totalParents, flows('from'), flows('to'));

  // A line must never point at a box that wasn't drawn. Refunds can push a period's total
  // spending to zero or below while single categories are still positive, so make sure the
  // Spending box exists whenever a line leaves it.
  const ids = new Set(nodes.map((n) => n.id));
  if (!ids.has('spend') && flows('from') > 0) { nodes.push(spendNode); ids.add('spend'); }
  const drawn = links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.value > 0);

  // Layout: one shared scale so heights compare across columns.
  const colTotals = [0, 1, 2, 3].map((c) => nodes.filter((n) => n.col === c).reduce((s, n) => s + n.value, 0));
  const colCounts = [0, 1, 2, 3].map((c) => nodes.filter((n) => n.col === c).length);
  const usable = (c: number) => height - top * 2 - GAP * Math.max(0, colCounts[c] - 1);
  const k = Math.min(...[0, 1, 2, 3].filter((c) => colTotals[c] > 0).map((c) => usable(c) / colTotals[c]));
  if (!Number.isFinite(k) || nodes.length < 2) return <div className="empty">No cash flow yet for this period.</div>;

  const pos = new Map<string, { x: number; y: number; h: number; out: number; in: number }>();
  for (let c = 0; c < 4; c++) {
    const col = nodes.filter((n) => n.col === c);
    const total = colTotals[c] * k + GAP * Math.max(0, col.length - 1);
    let y = top + (height - top * 2 - total) / 2;
    for (const n of col) {
      const h = Math.max(1.5, n.value * k);
      pos.set(n.id, { x: COLS[c], y, h, out: 0, in: 0 });
      y += h + GAP;
    }
  }

  const paths = drawn.map((l, i) => {
    const a = pos.get(l.from)!;
    const b = pos.get(l.to)!;
    const t = l.value * k;
    const y0 = a.y + a.out + t / 2;
    const y1 = b.y + b.in + t / 2;
    a.out += t;
    b.in += t;
    const x0 = a.x + NODE_W;
    const x1 = b.x;
    const mx = (x0 + x1) / 2;
    return <path key={i} d={`M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`} stroke={l.color} strokeWidth={Math.max(1, t)} fill="none" opacity={0.42} />;
  });

  // Keep labels at least 26px apart so small nodes don't overlap.
  const labelY = new Map<string, number>();
  let bottom = height;
  for (let c = 0; c < 4; c++) {
    let prev = -Infinity;
    for (const n of nodes.filter((x) => x.col === c)) {
      const p = pos.get(n.id)!;
      const y = Math.max(p.y + p.h / 2, prev + 26);
      labelY.set(n.id, y);
      prev = y;
      bottom = Math.max(bottom, y + 16);
    }
  }

  return (
    <svg className="sankey" viewBox={`0 0 ${W} ${bottom}`} width="100%" role="img" aria-label="Cash flow">
      {paths}
      {nodes.map((n) => {
        const p = pos.get(n.id)!;
        const right = n.col === 3;
        const left = n.col === 0;
        const tx = right ? p.x + NODE_W + 8 : left ? p.x - 8 : p.x + NODE_W + 8;
        const anchor = left ? 'end' : 'start';
        const cy = labelY.get(n.id)!;
        return (
          <g key={n.id}>
            <rect x={p.x} y={p.y} width={NODE_W} height={p.h} fill={n.color} />
            <text x={tx} y={cy - 2} textAnchor={anchor} className="sk-label">{n.label}</text>
            <text x={tx} y={cy + 11} textAnchor={anchor} className="sk-value">{money(n.value)}</text>
          </g>
        );
      })}
    </svg>
  );
}
