// Gomoku search helpers shared by the rules module (timeout move) and the bot. Pure and deterministic.
// Not a minimax engine: a threat-based evaluator. Each empty cell is scored per direction by the best
// line pattern it would create (five, open four, four, open three, three, two, one), with bonuses for
// double threats. The pattern weights live in policy.json and are tuned by tools/train-gomoku.mjs.

import policy from './policy.json' with { type: 'json' };

export const DEFAULT_PARAMS = policy.params;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const FIVE = 1e6;
const OPEN4 = 30000;

export function toGrid(board) {
  return Uint8Array.from(board, (v) => (v === 'X' ? 1 : v === 'O' ? 2 : 0));
}

// 9 cells along a direction centred on (r, c) with the centre set to p. Off-board counts as blocked (3).
function line9(g, n, r, c, dr, dc, p, a) {
  for (let i = -4; i <= 4; i++) {
    const rr = r + dr * i, cc = c + dc * i;
    a[i + 4] = rr < 0 || cc < 0 || rr >= n || cc >= n ? 3 : g[rr * n + cc];
  }
  a[4] = p;
  return a;
}

// Exact-five rule ("standard" gomoku): six or more in a row does not win. Set by chooseMove for the
// length of one synchronous call, so the pattern helpers below need no extra argument.
let EXACT = false;

// Is there a five-window through the centre made only of p? (With EXACT, not part of a longer run.)
function fiveThrough(a, p) {
  for (let s = 0; s <= 4; s++) {
    if (a[s] === p && a[s + 1] === p && a[s + 2] === p && a[s + 3] === p && a[s + 4] === p) {
      if (!EXACT || ((s === 0 || a[s - 1] !== p) && (s === 4 || a[s + 5] !== p))) return true;
    }
  }
  return false;
}

// Number of distinct empty cells that complete a five through the centre.
function completions(a, p) {
  let n = 0;
  for (let e = 0; e < 9; e++) {
    if (a[e] !== 0) continue;
    a[e] = p;
    if (fiveThrough(a, p)) n++;
    a[e] = 0;
  }
  return n;
}

const C_ZERO = 0, C_ONE = 1, C_TWO = 2, C_THREE = 3, C_OPEN3 = 4, C_FOUR = 5, C_OPEN4 = 6, C_FIVE = 7;

function classify(a, p) {
  if (fiveThrough(a, p)) return C_FIVE;
  let maxk = 0;
  for (let s = 0; s <= 4; s++) {
    let k = 0, dead = false;
    for (let i = s; i < s + 5; i++) {
      const v = a[i];
      if (v === p) k++;
      else if (v !== 0) { dead = true; break; }
    }
    if (!dead && k > maxk) maxk = k;
  }
  if (maxk === 0) return C_ZERO;
  if (maxk === 1) return C_ONE;
  if (maxk === 2) return C_TWO;
  if (maxk === 3) {
    // Three stones in a live window: can one more stone make an open four / a four?
    let best = C_THREE;
    for (let e = 0; e < 9; e++) {
      if (a[e] !== 0) continue;
      a[e] = p;
      const comps = completions(a, p);
      a[e] = 0;
      if (comps >= 2) return C_OPEN3;
      if (comps === 1) best = C_THREE;
    }
    return best;
  }
  const comps = completions(a, p);
  return comps >= 2 ? C_OPEN4 : C_FOUR;
}

const _a = new Array(9);

// Score of player p putting a stone on empty cell (r, c): { score, five, win }.
// `win` means the move creates an unstoppable threat (open four, double four, four plus open three).
export function attack(g, n, r, c, p, P = DEFAULT_PARAMS) {
  let score = 0, fours = 0, open3 = 0, open4 = false;
  for (let d = 0; d < 4; d++) {
    const cls = classify(line9(g, n, r, c, DIRS[d][0], DIRS[d][1], p, _a), p);
    if (cls === C_FIVE) return { score: FIVE, five: true, win: true, fours: 0 };
    if (cls === C_OPEN4) { open4 = true; score += OPEN4; }
    else if (cls === C_FOUR) { fours++; score += P.four; }
    else if (cls === C_OPEN3) { open3++; score += P.open3; }
    else if (cls === C_THREE) score += P.three;
    else if (cls === C_TWO) score += P.two;
    else if (cls === C_ONE) score += P.one;
  }
  const win = open4 || fours >= 2 || (fours >= 1 && open3 >= 1);
  if (win) score += P.dbl;
  else if (open3 >= 2) score += P.dbl * 0.4;
  return { score, five: false, win, fours };
}

export function fiveRun(g, n, r, c, p) {
  // true when a stone of p at (r, c) makes five or more in a row
  for (const [dr, dc] of DIRS) {
    let k = 1;
    for (let s = 1; s < 6; s++) { const rr = r + dr * s, cc = c + dc * s; if (rr < 0 || cc < 0 || rr >= n || cc >= n || g[rr * n + cc] !== p) break; k++; }
    for (let s = 1; s < 6; s++) { const rr = r - dr * s, cc = c - dc * s; if (rr < 0 || cc < 0 || rr >= n || cc >= n || g[rr * n + cc] !== p) break; k++; }
    if (EXACT ? k === 5 : k >= 5) return true;
  }
  return false;
}

// Empty cells within `radius` of any stone (or of `near` when given and it has candidates).
export function candidates(g, n, near = null, radius = 2) {
  const mark = new Uint8Array(n * n);
  let any = false;
  const spread = (r0, c0) => {
    for (let r = Math.max(0, r0 - radius); r <= Math.min(n - 1, r0 + radius); r++) {
      for (let c = Math.max(0, c0 - radius); c <= Math.min(n - 1, c0 + radius); c++) {
        if (!g[r * n + c]) mark[r * n + c] = 1;
      }
    }
  };
  if (near) {
    spread(near.r, near.c);
    for (let i = 0; i < mark.length; i++) if (mark[i]) any = true;
  }
  if (!any) {
    for (let i = 0; i < g.length; i++) if (g[i]) { any = true; spread((i / n) | 0, i % n); }
  }
  const out = [];
  if (!any) { const m = (n / 2) | 0; out.push([m, m]); return out; }
  for (let i = 0; i < mark.length; i++) if (mark[i]) out.push([(i / n) | 0, i % n]);
  return out;
}


// Cells where p (who just placed at r, c) would complete a five next move.
function fiveCells(g, n, r, c, p) {
  const out = [];
  for (const [dr, dc] of DIRS) {
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const rr = r + dr * i, cc = c + dc * i;
      if (rr < 0 || cc < 0 || rr >= n || cc >= n || g[rr * n + cc]) continue;
      g[rr * n + cc] = p;
      const ok = fiveRun(g, n, rr, cc, p);
      g[rr * n + cc] = 0;
      if (ok && !out.some((q) => q[0] === rr && q[1] === cc)) out.push([rr, cc]);
    }
  }
  return out;
}

// Victory by continuous fours: can p force a win by playing only fours (each forces one reply)?
// Returns the first move [r, c] of such a sequence, or null. Depth counts p's moves.
export function vcf(g, n, p, depth, P) {
  if (depth <= 0) return null;
  const opp = 3 - p;
  for (const [r, c] of candidates(g, n, null, 1)) {
    if (g[r * n + c]) continue;
    const a = attack(g, n, r, c, p, P);
    if (a.five) return [r, c];
    if (a.fours < 1 && !a.win) continue;
    g[r * n + c] = p;
    const need = fiveCells(g, n, r, c, p);
    let ok = false;
    if (need.length >= 2) ok = true;
    else if (need.length === 1) {
      const [dr, dc] = need[0];
      // the reply must not win for the opponent
      {
        g[dr * n + dc] = opp;
        const oppWins = fiveRun(g, n, dr, dc, opp);
        ok = !oppWins && vcf(g, n, p, depth - 1, P) !== null;
        g[dr * n + dc] = 0;
      }
    }
    g[r * n + c] = 0;
    if (ok) return [r, c];
  }
  return null;
}

const LEVELS = {
  easy: { noise: 0.9, top: 6, seeWin: 0.8, seeBlock: 0.6, seeThreat: 0.25, look: 0 },
  medium: { noise: 0.3, top: 3, seeWin: 1, seeBlock: 1, seeThreat: 0.8, look: 0 },
  hard: { noise: 0, top: 1, seeWin: 1, seeBlock: 1, seeThreat: 1, look: 6, vcf: 3 },
  fast: { noise: 0, top: 1, seeWin: 1, seeBlock: 1, seeThreat: 1, look: 0 }, // training and timeouts
};

// Choose a cell for `mark` ('X' | 'O'). Returns [r, c]. opts: { level, rng, near, params, exact }.
export function chooseMove(board, n, mark, opts = {}) {
  EXACT = !!opts.exact;
  try { return choose(board, n, mark, opts); } finally { EXACT = false; }
}

function choose(board, n, mark, opts) {
  const { level = 'hard', rng = Math.random, near = null, params = DEFAULT_PARAMS } = opts;
  const L = LEVELS[level] || LEVELS.hard;
  const g = toGrid(board);
  const me = mark === 'X' ? 1 : 2, opp = 3 - me;
  const cands = candidates(g, n);
  if (!g.some(Boolean)) {
    // Opening move: centre, with a one-cell wobble for weaker levels.
    const m = (n / 2) | 0;
    if (level === 'hard' || level === 'fast') return [m, m];
    return [m + Math.floor(rng() * 3) - 1, m + Math.floor(rng() * 3) - 1];
  }
  const P = params;
  const rows = cands.map(([r, c]) => {
    const a = attack(g, n, r, c, me, P), d = attack(g, n, r, c, opp, P);
    let total = a.score + P.def * d.score;
    // Near a given stone (timeouts): cells far from it are strongly discouraged, never wins or blocks.
    if (near && Math.max(Math.abs(r - near.r), Math.abs(c - near.c)) > 2) total *= 0.2;
    return { r, c, a, d, total };
  });
  const byTotal = (x, y) => y.total - x.total;
  const roll = (p) => p >= 1 || rng() < p;

  const win = rows.find((x) => x.a.five);
  if (win && roll(L.seeWin)) return [win.r, win.c];
  const must = rows.filter((x) => x.d.five);
  if (must.length && roll(L.seeBlock)) return pickBest(must.sort(byTotal));
  const mine = rows.filter((x) => x.a.win);
  if (mine.length && roll(L.seeThreat)) return pickBest(mine.sort(byTotal));
  if (L.vcf) {
    const v = vcf(g, n, me, L.vcf, P);
    if (v) return v;
  }
  const theirs = rows.filter((x) => x.d.win);
  if (theirs.length && roll(L.seeThreat)) return pickBest(theirs.sort(byTotal));

  if (L.noise > 0) for (const x of rows) x.total *= 1 + L.noise * (rng() * 2 - 1);
  rows.sort(byTotal);
  const top = rows.slice(0, L.look || L.top);
  const pool = rows.slice(0, 14);
  if (L.look && top.length > 1) {
    // One ply of lookahead: discount a move by the best reply it hands the opponent.
    for (const x of top) {
      g[x.r * n + x.c] = me;
      let best = 0;
      for (const y of pool) {
        if (y === x) continue;
        const o = attack(g, n, y.r, y.c, opp, P).score + P.def * attack(g, n, y.r, y.c, me, P).score;
        if (o > best) best = o;
      }
      g[x.r * n + x.c] = 0;
      x.net = x.total - 0.55 * best;
    }
    top.sort((p, q) => q.net - p.net);
    return [top[0].r, top[0].c];
  }
  return pickBest(top, L.top > 1);

  function pickBest(list, spread = false) {
    const k = spread ? Math.min(list.length, L.top) : 1;
    const x = list[Math.min(k - 1, Math.floor(rng() * k))];
    return [x.r, x.c];
  }
}
