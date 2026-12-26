// FreeCell solver: greedy best-first search over the game's own moves (single cards, runs up to the
// free-space limit, cells), with the same safe autoplay the rules apply after every move, so a
// solution replays move for move through games/freecell/index.js. Used offline to vet deal numbers
// (tools/train-freecell.mjs) and by the bot, a budget at a time.
//
// Compact state: cards are 0..51 (suit * 13 + rank - 1, suits S H D C), cols[8] arrays bottom..top,
// cells[4] (-1 empty), home[4] = top rank per suit.
const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RED = [false, true, true, false];

export const code = (card) => SUITS.indexOf(card.slice(-1)) * 13 + RANKS.indexOf(card.slice(0, -1));
export const cardOf = (k) => RANKS[k % 13] + SUITS[(k / 13) | 0];
const rk = (k) => (k % 13) + 1;
const st = (k) => (k / 13) | 0;
const red = (k) => RED[(k / 13) | 0];
const fits = (k, onto) => rk(onto) === rk(k) + 1 && red(onto) !== red(k);

// From a rules board (or a view: FreeCell has nothing hidden).
export function fromBoard(board) {
  const cols = [];
  for (let i = 0; i < 8; i++) cols.push(board.piles['t' + i].c.map(code));
  const cells = [];
  for (let i = 0; i < 4; i++) { const c = board.piles['c' + i].c; cells.push(c.length ? code(c[c.length - 1]) : -1); }
  const home = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    const c = board.piles['f' + i].c;
    if (c.length) { const k = code(c[c.length - 1]); home[st(k)] = rk(k); }
  }
  return { cols, cells, home };
}

function safe(s, k) {
  const r = rk(k);
  if (r <= 2) return true;
  const h = s.home;
  return red(k) ? h[0] >= r - 1 && h[3] >= r - 1 : h[1] >= r - 1 && h[2] >= r - 1;
}
const canHome = (s, k) => s.home[st(k)] === rk(k) - 1;

function clone(s) {
  return { cols: s.cols.slice(), cells: s.cells.slice(), home: s.home.slice() };
}

// Apply a solver move {f, t, n} (f/t: 0-7 column, 8-11 cell, 12 home) and the autoplay after it.
export function step(s, m) {
  const n = clone(s);
  let moving;
  if (m.f >= 8) { moving = [n.cells[m.f - 8]]; n.cells[m.f - 8] = -1; }
  else { const col = n.cols[m.f]; moving = col.slice(col.length - m.n); n.cols[m.f] = col.slice(0, col.length - m.n); }
  if (m.t === 12) n.home[st(moving[0])] = rk(moving[0]);
  else if (m.t >= 8) n.cells[m.t - 8] = moving[0];
  else n.cols[m.t] = n.cols[m.t].concat(moving);
  runAutoplay(n);
  return n;
}

// Mirrors autoplayOps in index.js: lowest safe card first, cells then columns in order.
function runAutoplay(s) {
  for (;;) {
    let best = -1, bestR = 99;
    for (let i = 0; i < 4; i++) {
      const k = s.cells[i];
      if (k >= 0 && canHome(s, k) && safe(s, k) && rk(k) < bestR) { best = 8 + i; bestR = rk(k); }
    }
    for (let i = 0; i < 8; i++) {
      const col = s.cols[i];
      if (!col.length) continue;
      const k = col[col.length - 1];
      if (canHome(s, k) && safe(s, k) && rk(k) < bestR) { best = i; bestR = rk(k); }
    }
    if (best < 0) return;
    let k;
    if (best >= 8) { k = s.cells[best - 8]; s.cells[best - 8] = -1; }
    else { const col = s.cols[best]; k = col[col.length - 1]; s.cols[best] = col.slice(0, -1); }
    s.home[st(k)] = rk(k);
  }
}

export const homeCount = (s) => s.home[0] + s.home[1] + s.home[2] + s.home[3];

function runLen(col) {
  let n = col.length ? 1 : 0;
  for (let i = col.length - 1; i > 0; i--) { if (fits(col[i], col[i - 1])) n++; else break; }
  return n;
}

export function legalMoves(s) {
  const out = [];
  let free = 0, empty = 0, firstCell = -1, firstEmpty = -1;
  for (let i = 0; i < 4; i++) if (s.cells[i] < 0) { free++; if (firstCell < 0) firstCell = i; }
  for (let i = 0; i < 8; i++) if (!s.cols[i].length) { empty++; if (firstEmpty < 0) firstEmpty = i; }
  // Home.
  for (let i = 0; i < 4; i++) { const k = s.cells[i]; if (k >= 0 && canHome(s, k)) out.push({ f: 8 + i, t: 12, n: 1 }); }
  for (let i = 0; i < 8; i++) { const c = s.cols[i]; if (c.length && canHome(s, c[c.length - 1])) out.push({ f: i, t: 12, n: 1 }); }
  // Column to column.
  for (let i = 0; i < 8; i++) {
    const col = s.cols[i];
    if (!col.length) continue;
    const L = runLen(col);
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const dst = s.cols[j];
      if (dst.length) {
        const onto = dst[dst.length - 1];
        const cap = (free + 1) << empty;
        for (let k = 1; k <= Math.min(L, cap); k++) {
          if (fits(col[col.length - k], onto)) { out.push({ f: i, t: j, n: k }); break; }
        }
      } else if (j === firstEmpty) {
        const cap = (free + 1) << (empty - 1);
        const maxK = Math.min(L, cap);
        for (let k = maxK; k >= 1; k--) {
          if (k === col.length) continue; // moving a whole column into an empty one changes nothing
          out.push({ f: i, t: j, n: k });
        }
      }
    }
  }
  // Cell to column.
  for (let c = 0; c < 4; c++) {
    const k = s.cells[c];
    if (k < 0) continue;
    for (let j = 0; j < 8; j++) {
      const dst = s.cols[j];
      if (dst.length ? fits(k, dst[dst.length - 1]) : j === firstEmpty) out.push({ f: 8 + c, t: j, n: 1 });
    }
  }
  // Column to cell.
  if (firstCell >= 0) for (let i = 0; i < 8; i++) if (s.cols[i].length) out.push({ f: i, t: 8 + firstCell, n: 1 });
  return out;
}

// Canonical key: cells as a sorted set, columns as a sorted multiset.
export function keyOf(s) {
  const cols = s.cols.map((c) => String.fromCharCode(...c.map((k) => k + 48))).sort();
  const cells = s.cells.filter((k) => k >= 0).sort((a, b) => a - b);
  return String.fromCharCode(...cells.map((k) => k + 48)) + '/' + cols.join('|');
}

// Lower is better.
export function score(s) {
  let h = (52 - homeCount(s)) * 6;
  let free = 0, empty = 0;
  for (let i = 0; i < 4; i++) if (s.cells[i] < 0) free++;
  for (let i = 0; i < 8; i++) {
    const col = s.cols[i];
    if (!col.length) { empty++; continue; }
    // Cards sitting above a lower card of the same column block it.
    let min = 99;
    for (let j = 0; j < col.length; j++) {
      const r = rk(col[j]);
      if (r > min) h += 2;
      if (r < min) min = r;
    }
    // Depth of the next card each suit needs.
    for (let j = 0; j < col.length; j++) {
      const k = col[j];
      if (rk(k) === s.home[st(k)] + 1) h += (col.length - 1 - j) * 1.5;
    }
    // Ordered runs are cheap to move.
    h -= runLen(col) * 0.5;
  }
  h += (4 - free) * 1.5;
  h -= empty * 3;
  return h;
}

// Binary heap of [priority, node].
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(p, v) {
    const a = this.a; a.push([p, v]);
    let i = a.length - 1;
    while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]]; i = m;
      }
    }
    return top[1];
  }
}

// Best-first search from s. Returns { solved, path: [moves], nodes, best } where path leads to the
// solution or, when the budget runs out, to the best state seen. `noise` (0..1) blurs the ordering
// (weaker bots), `rng` drives it. Each node costs about 15-20 microseconds.
// `timeMs` (optional) also stops the search after that long, so a bot call never runs over.
const clock = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
export function solve(start, { budget = 60000, noise = 0, rng = Math.random, gWeight = 0.05, avoid = null, timeMs = 0 } = {}) {
  const stopAt = timeMs ? clock() + timeMs : 0;
  const s0 = clone(start);
  // No autoplay at the root: the rules only autoplay after a move.
  // `avoid`: positions already visited in this game (a bot's memory), so it does not walk in circles.
  const seen = new Set(avoid || []);
  seen.add(keyOf(s0));
  const heap = new Heap();
  const root = { s: s0, m: null, p: null, g: 0 };
  heap.push(score(s0), root);
  let best = root, bestH = score(s0);
  let nodes = 0;
  while (heap.size && nodes < budget) {
    const node = heap.pop();
    nodes++;
    if (stopAt && (nodes & 31) === 0 && clock() > stopAt) break;
    if (homeCount(node.s) === 52) return { solved: true, path: pathOf(node), nodes, best: node };
    for (const m of legalMoves(node.s)) {
      const ns = step(node.s, m);
      const key = keyOf(ns);
      if (seen.has(key)) continue;
      seen.add(key);
      const child = { s: ns, m, p: node, g: node.g + 1 };
      let h = score(ns);
      if (h < bestH) { bestH = h; best = child; }
      if (homeCount(ns) === 52) return { solved: true, path: pathOf(child), nodes, best: child };
      if (noise) h += (rng() - 0.5) * noise * 20;
      heap.push(h + child.g * gWeight, child);
    }
  }
  return { solved: false, path: pathOf(best), nodes, best };
}

function pathOf(node) {
  const out = [];
  for (let n = node; n && n.m; n = n.p) out.push(n.m);
  return out.reverse();
}

// A solver move as a rules move on `board` (foundation and cell ids resolved on the real board).
export function toGameMove(m, board) {
  const from = m.f >= 8 ? 'c' + (m.f - 8) : 't' + m.f;
  let to;
  if (m.t === 12) {
    const p = board.piles[from];
    const card = p.c[p.c.length - 1];
    to = null;
    let empty = null;
    for (let i = 0; i < 4; i++) {
      const f = board.piles['f' + i].c;
      if (f.length && f[f.length - 1].slice(-1) === card.slice(-1)) { to = 'f' + i; break; }
      if (!f.length && empty === null) empty = 'f' + i;
    }
    if (!to) to = empty;
  } else to = m.t >= 8 ? 'c' + (m.t - 8) : 't' + m.t;
  return { type: 'move', from, to, n: m.n };
}
