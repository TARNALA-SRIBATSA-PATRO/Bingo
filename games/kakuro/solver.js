// Kakuro constraint solver. A grid is n x n; `open` marks the white cells. A run is a maximal line of
// white cells with a sum; its digits are 1-9, all different.

// COMBOS[len][sum] = list of digit masks (bit d-1 = digit d) of that many digits adding to sum.
const COMBOS = Array.from({ length: 10 }, () => ({}));
for (let m = 1; m < 512; m += 1) {
  let len = 0;
  let sum = 0;
  for (let d = 1; d <= 9; d += 1) if (m & (1 << (d - 1))) { len += 1; sum += d; }
  (COMBOS[len][sum] ||= []).push(m);
}
export const combos = (len, sum) => COMBOS[len]?.[sum] || [];

export function runsOf(n, open) {
  const out = [];
  for (const across of [true, false]) {
    for (let a = 0; a < n; a += 1) {
      let cells = [];
      for (let b = 0; b <= n; b += 1) {
        const i = across ? a * n + b : b * n + a;
        if (b < n && open[i]) cells.push(i);
        else if (cells.length) { out.push({ across, cells }); cells = []; }
      }
    }
  }
  return out;
}

const single = (m) => m && !(m & (m - 1));
const digitOf = (m) => 32 - Math.clz32(m);
const count = (m) => { let k = 0; for (let v = m; v; v &= v - 1) k += 1; return k; };

function propagate(cand, runs, runsAt, queue) {
  const queued = new Set(queue);
  while (queue.length) {
    const r = queue.pop();
    queued.delete(r);
    const run = runs[r];
    let fixed = 0;
    for (const i of run.cells) {
      if (!single(cand[i])) continue;
      if (fixed & cand[i]) return false;
      fixed |= cand[i];
    }
    let all = 0;
    for (const i of run.cells) all |= cand[i];
    let allow = 0;
    let need = -1;
    for (const c of combos(run.cells.length, run.sum)) {
      if ((c & all) === c && (c & fixed) === fixed) { allow |= c; need &= c; }
    }
    if (!allow) return false;
    for (const i of run.cells) {
      let next = cand[i] & allow;
      if (!single(next)) next &= ~fixed;
      // A digit every combination needs, with only this cell able to take it.
      for (let v = need & next; v; v &= v - 1) {
        const bit = v & -v;
        if (!run.cells.some((j) => j !== i && cand[j] & bit)) { next = bit; break; }
      }
      if (next === cand[i]) continue;
      if (!next) return false;
      cand[i] = next;
      for (const q of runsAt[i]) if (!queued.has(q)) { queued.add(q); queue.push(q); }
    }
  }
  return true;
}

// The candidate masks left after logic alone (no guessing), or null if the sums cannot be met.
export function reduce(n, runs, runsAt) {
  const cand = new Array(n * n).fill(0);
  for (const run of runs) for (const i of run.cells) cand[i] = 511;
  return propagate(cand, runs, runsAt, runs.map((_, r) => r)) ? cand : null;
}

export const openCount = (cand) => cand.reduce((k, m) => k + (m && !single(m) ? 1 : 0), 0);

// Up to `limit` solutions of runs [{cells, sum}], each as an array of digits (0 in black cells).
// `exhausted` is set when the node budget ran out (treat as not proven).
export function solveRuns(n, runs, { limit = 2, budget = 3000 } = {}) {
  const runsAt = Array.from({ length: n * n }, () => []);
  runs.forEach((run, r) => run.cells.forEach((i) => runsAt[i].push(r)));
  const cand = new Array(n * n).fill(0);
  runs.forEach((run) => run.cells.forEach((i) => { cand[i] = 511; }));
  const found = [];
  let nodes = 0;
  let exhausted = false;
  const rec = (state, queue) => {
    if (found.length >= limit || exhausted) return;
    if (++nodes > budget) { exhausted = true; return; }
    if (!propagate(state, runs, runsAt, queue)) return;
    let best = -1;
    let bn = 99;
    for (let i = 0; i < state.length; i += 1) {
      const k = state[i] && !single(state[i]) ? count(state[i]) : 99;
      if (k < bn) { bn = k; best = i; }
    }
    if (best < 0) { found.push(state.map((m) => (m ? digitOf(m) : 0))); return; }
    for (let v = state[best]; v; v &= v - 1) {
      const next = state.slice();
      next[best] = v & -v;
      rec(next, [...runsAt[best]]);
    }
  };
  rec(cand, runs.map((_, r) => r));
  return { solutions: found, exhausted };
}
