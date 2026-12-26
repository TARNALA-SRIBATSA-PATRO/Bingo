// Mine logic from the visible numbers only: certain cells first, then the odds of each hidden cell.
import { neighbours } from './field.js';

const ENUM_LIMIT = 20;

export function analyse(cells, w, h, mines, { exact = true } = {}) {
  const known = new Set(); // certain mines
  const safe = new Set();
  cells.forEach((c, i) => { if (c === 9) known.add(i); });
  const constraints = () => {
    const out = [];
    for (let i = 0; i < cells.length; i += 1) {
      const n = cells[i];
      if (!(n >= 1 && n <= 8)) continue;
      let need = n;
      const vars = [];
      for (const j of neighbours(i, w, h)) {
        if (known.has(j)) need -= 1;
        else if ((cells[j] === -1 || cells[j] === -2) && !safe.has(j)) vars.push(j);
      }
      if (vars.length) out.push({ vars, need });
    }
    return out;
  };
  let list = constraints();
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of list) {
      if (c.need === 0) { for (const v of c.vars) if (!safe.has(v)) { safe.add(v); changed = true; } }
      else if (c.need === c.vars.length) { for (const v of c.vars) if (!known.has(v)) { known.add(v); changed = true; } }
    }
    if (!changed) {
      // Subset rule: if one clue's cells lie inside another's, the difference is its own clue.
      for (const a of list) for (const b of list) {
        if (a === b || a.vars.length >= b.vars.length || !a.vars.every((v) => b.vars.includes(v))) continue;
        const rest = b.vars.filter((v) => !a.vars.includes(v));
        const need = b.need - a.need;
        const into = need === 0 ? safe : need === rest.length ? known : null;
        if (into) for (const v of rest) if (!into.has(v)) { into.add(v); changed = true; }
      }
    }
    if (changed) list = constraints();
  }

  const prob = new Map();
  const unknown = [];
  cells.forEach((c, i) => { if ((c === -1 || c === -2) && !known.has(i) && !safe.has(i)) unknown.push(i); });
  const frontier = new Set(list.flatMap((c) => c.vars));
  for (const v of frontier) {
    prob.set(v, Math.max(...list.filter((c) => c.vars.includes(v)).map((c) => c.need / c.vars.length)));
  }
  if (exact) {
    // Split the frontier into independent groups and count every assignment of the small ones.
    const seen = new Set();
    for (const start of frontier) {
      if (seen.has(start)) continue;
      const vars = [start];
      seen.add(start);
      const cons = new Set();
      for (let k = 0; k < vars.length; k += 1) {
        for (const c of list) {
          if (!c.vars.includes(vars[k])) continue;
          cons.add(c);
          for (const v of c.vars) if (!seen.has(v)) { seen.add(v); vars.push(v); }
        }
      }
      if (vars.length > ENUM_LIMIT) continue;
      const rows = [...cons].map((c) => ({ idx: c.vars.map((v) => vars.indexOf(v)), need: c.need }));
      const val = new Array(vars.length).fill(-1);
      const hits = new Array(vars.length).fill(0);
      let total = 0;
      const ok = () => rows.every((r) => {
        let on = 0;
        let free = 0;
        for (const i of r.idx) { if (val[i] < 0) free += 1; else on += val[i]; }
        return on <= r.need && on + free >= r.need;
      });
      const walk = (k) => {
        if (k === vars.length) { total += 1; val.forEach((x, i) => { hits[i] += x; }); return; }
        for (const x of [0, 1]) { val[k] = x; if (ok()) walk(k + 1); }
        val[k] = -1;
      };
      walk(0);
      if (total) vars.forEach((v, i) => {
        prob.set(v, hits[i] / total);
        if (hits[i] === 0) safe.add(v);
        else if (hits[i] === total) known.add(v);
      });
    }
  }
  const expected = [...frontier].reduce((a, v) => a + (known.has(v) || safe.has(v) ? 0 : prob.get(v)), 0);
  const rest = unknown.filter((i) => !frontier.has(i));
  const restProb = rest.length ? Math.min(1, Math.max(0, (mines - known.size - expected) / rest.length)) : 1;
  for (const i of rest) prob.set(i, restProb);
  return { safe: [...safe].filter((i) => cells[i] === -1), known, prob, unknown: unknown.filter((i) => !safe.has(i) && !known.has(i)) };
}

// Cells certain to be safe; once every mine is known, all the other closed cells are.
const certain = (cells, mines, r) => (r.safe.length || r.known.size !== mines
  ? r.safe
  : cells.flatMap((c, i) => (c === -1 && !r.known.has(i) ? [i] : [])));

// Can this field be cleared from the first tap by logic alone, with no guess? Opens what is certain
// (counting rules first, full odds only when they stall) and uses the mine count at the end.
export function logicClears(field, first, w, h, mines) {
  const cells = new Array(w * h).fill(-1);
  const open = (start) => {
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (cells[i] !== -1) continue;
      cells[i] = field.num[i];
      if (field.num[i] === 0) for (const j of neighbours(i, w, h)) if (cells[j] === -1) stack.push(j);
    }
  };
  if (field.mine[first]) return false;
  open(first);
  const safeTotal = w * h - mines;
  for (let guard = 0; guard < w * h; guard += 1) {
    if (cells.filter((c) => c >= 0).length === safeTotal) return true;
    const r = analyse(cells, w, h, mines, { exact: false });
    let next = certain(cells, mines, r);
    if (!next.length) next = certain(cells, mines, analyse(cells, w, h, mines, { exact: true }));
    if (!next.length) return false;
    for (const i of next) { if (field.mine[i]) return false; open(i); }
  }
  return false;
}
