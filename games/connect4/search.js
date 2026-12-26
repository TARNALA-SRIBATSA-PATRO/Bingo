// Connect Four search: negamax with alpha-beta on a flat Int8Array board and a linear learned
// evaluation. No dependency on policy.json, so the trainer can import it. Deterministic: the time
// limit is a node budget, not a clock.
//
// Board: Int8Array(42), index row * 7 + col, row 0 is the TOP row. 0 empty, 1 and 2 the two sides.

export const COLS = 7;
export const ROWS = 6;
export const N_FEATURES = 9;
const ORDER = [3, 2, 4, 1, 5, 0, 6];
const WIN = 1000000;

// All 69 windows of four cells.
export const WINDOWS = (() => {
  const w = [];
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (const [dr, dc] of dirs) {
    const er = r + dr * 3, ec = c + dc * 3;
    if (er < 0 || er >= ROWS || ec < 0 || ec >= COLS) continue;
    w.push([0, 1, 2, 3].map((k) => (r + dr * k) * COLS + c + dc * k));
  }
  return w;
})();

// Naive starting weights (no centre or parity knowledge), also the "untuned" baseline the trainer measures itself against.
// [my twos, my threes, opp twos, opp threes, centre column, my odd threat, my even threat, opp odd threat, opp even threat]
export const UNTUNED_WEIGHTS = [1, 3, -1, -3, 0, 0, 0, 0, 0];

// Features for `side`: a vector of N_FEATURES numbers. `heights[c]` = discs in column c.
export function features(b, side, heights, out = new Array(N_FEATURES).fill(0)) {
  out.fill(0);
  const opp = 3 - side;
  for (let i = 0; i < WINDOWS.length; i++) {
    const w = WINDOWS[i];
    let m = 0, o = 0, empty = -1;
    for (let k = 0; k < 4; k++) {
      const v = b[w[k]];
      if (v === side) m++; else if (v === opp) o++; else empty = w[k];
    }
    if (m && o) continue;
    if (m === 2) out[0]++;
    else if (o === 2) out[2]++;
    else if (m === 3 || o === 3) {
      const r = (empty / COLS) | 0, c = empty % COLS;
      const fromBottom = ROWS - r;
      const playable = heights[c] === fromBottom - 1;
      if (m === 3) { out[1]++; if (!playable) out[fromBottom & 1 ? 5 : 6]++; }
      else { out[3]++; if (!playable) out[fromBottom & 1 ? 7 : 8]++; }
    }
  }
  for (let r = 0; r < ROWS; r++) {
    const v = b[r * COLS + 3];
    if (v === side) out[4]++; else if (v === opp) out[4]--;
  }
  return out;
}

const FEAT = new Array(N_FEATURES).fill(0);
export function evaluate(b, side, heights, weights) {
  features(b, side, heights, FEAT);
  let s = 0;
  for (let i = 0; i < N_FEATURES; i++) s += weights[i] * FEAT[i];
  return s;
}

// Does the disc just placed at idx win for `side`?
export function winsAt(b, idx, side) {
  const r = (idx / COLS) | 0, c = idx % COLS;
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let d = 0; d < 4; d++) {
    const dr = dirs[d][0], dc = dirs[d][1];
    let n = 1;
    for (let rr = r + dr, cc = c + dc; rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === side; rr += dr, cc += dc) n++;
    for (let rr = r - dr, cc = c - dc; rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === side; rr -= dr, cc -= dc) n++;
    if (n >= 4) return true;
  }
  return false;
}

export function heightsOf(b) {
  const h = new Array(COLS).fill(0);
  for (let c = 0; c < COLS; c++) for (let r = ROWS - 1; r >= 0; r--) if (b[r * COLS + c]) h[c]++;
  return h;
}

// Build a board from a view grid: the bot is 1, everyone else 2.
export function boardFromGrid(grid, me) {
  const b = new Int8Array(ROWS * COLS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const v = grid[r][c];
    b[r * COLS + c] = !v ? 0 : v === me ? 1 : 2;
  }
  return b;
}

class Search {
  constructor(b, weights, budget) {
    this.b = b; this.w = weights; this.budget = budget; this.nodes = 0; this.aborted = false;
    this.h = heightsOf(b);
    this.moves = this.h.reduce((a, x) => a + x, 0);
    this.ords = [];
    this.hist = [null, new Array(COLS).fill(0), new Array(COLS).fill(0)];
  }

  negamax(side, depth, alpha, beta) {
    if (++this.nodes > this.budget) { this.aborted = true; return 0; }
    if (this.moves === ROWS * COLS) return 0;
    if (depth === 0) return evaluate(this.b, side, this.h, this.w);
    const { b, h } = this;
    let best = -Infinity;
    const ord = this.order(side, depth);
    for (let k = 0; k < COLS; k++) {
      const c = ord[k];
      if (h[c] >= ROWS) continue;
      const idx = (ROWS - 1 - h[c]) * COLS + c;
      b[idx] = side; h[c]++; this.moves++;
      let v;
      if (winsAt(b, idx, side)) v = WIN + depth;
      else v = -this.negamax(3 - side, depth - 1, -beta, -alpha);
      b[idx] = 0; h[c]--; this.moves--;
      if (this.aborted) return 0;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) { this.hist[side][c] += depth * depth; break; }
    }
    return best;
  }

  // Columns best first: centre bias plus how often each column caused a cutoff.
  order(side, depth) {
    const hs = this.hist[side];
    const o = this.ords[depth] || (this.ords[depth] = new Array(COLS));
    for (let i = 0; i < COLS; i++) o[i] = ORDER[i];
    for (let i = 1; i < COLS; i++) { // insertion sort, stable so the centre bias breaks ties
      const c = o[i];
      let j = i - 1;
      while (j >= 0 && hs[o[j]] < hs[c]) { o[j + 1] = o[j]; j--; }
      o[j + 1] = c;
    }
    return o;
  }

  // Score every legal column at this depth (full window, so ties are real ties). null if aborted.
  root(side, depth) {
    const { b, h } = this;
    const scores = new Array(COLS).fill(null);
    let alpha = -Infinity;
    for (let k = 0; k < COLS; k++) {
      const c = ORDER[k];
      if (h[c] >= ROWS) continue;
      const idx = (ROWS - 1 - h[c]) * COLS + c;
      b[idx] = side; h[c]++; this.moves++;
      let v;
      if (winsAt(b, idx, side)) v = WIN + depth;
      // alpha - 1 keeps moves tied with the best exact, so ties can be picked at random.
      else v = -this.negamax(3 - side, depth - 1, -Infinity, -(alpha - 1));
      b[idx] = 0; h[c]--; this.moves--;
      if (this.aborted) return null;
      scores[c] = v;
      if (v > alpha) alpha = v;
    }
    return scores;
  }
}

// Search for `side` on board b. depth is the fixed depth, or the maximum when budget is given
// (iterative deepening, stopping when the node budget runs out; the last finished depth counts).
// Returns { scores: per-column (null = illegal), depth, nodes }.
export function search(b, side, weights, depth, budget = Infinity) {
  const s = new Search(b, weights, budget);
  let scores = null, done = 0;
  for (let d = 1; d <= depth; d++) {
    const r = s.root(side, d);
    if (!r) break;
    scores = r; done = d;
    if (r.some((v) => v !== null && v >= WIN)) break; // forced win found
  }
  if (!scores) scores = s.root(side, 1) || new Array(COLS).fill(null);
  return { scores, depth: done, nodes: s.nodes };
}

export function bestColumns(scores) {
  let best = -Infinity;
  for (const v of scores) if (v !== null && v > best) best = v;
  const out = [];
  scores.forEach((v, c) => { if (v !== null && v === best) out.push(c); });
  return out;
}
