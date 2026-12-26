// Hex bot: Monte Carlo tree search with RAVE (all-moves-as-first) and virtual-connection knowledge.
//  - Priors: a new child starts with virtual wins when it makes a bridge with an own stone, sits
//    next to an own stone, answers the opponent's last stone, or is near the centre.
//  - Playouts fill the board at random but save bridges: when the opponent plays into one of the
//    two cells that keep two of our stones bridged, we take the other one.
//  - Before searching: win at once if possible, and block a single cell that would win at once for
//    the opponent.
// The parameters in policy.json are tuned by self-play (tools/train-hex.mjs). Each move stays under
// the playout budget and a 72 ms wall-clock guard, so a busy machine never waits long.

import policy from './policy.json' with { type: 'json' };
import { neighbours, connected, RED, BLUE } from './index.js';

export const DEFAULT_P = policy.p;

const BR_CACHE = {};
// For each cell x: [a, b, y] where a and b are two cells bridged through x and y (the carrier).
export function bridges(n) {
  if (BR_CACHE[n]) return BR_CACHE[n];
  const nb = neighbours(n);
  const out = Array.from({ length: n * n }, () => []);
  const pairs = Array.from({ length: n * n }, () => []); // bridge partners of each cell: [b, x, y]
  for (let a = 0; a < n * n; a++) {
    const na = new Set(nb[a]);
    const seen = new Set();
    for (const x of nb[a]) for (const b of nb[x]) {
      if (b === a || na.has(b) || seen.has(b)) continue;
      const common = nb[b].filter((t) => na.has(t));
      if (common.length !== 2) continue;
      seen.add(b);
      pairs[a].push([b, common[0], common[1]]);
      if (a < b) {
        out[common[0]].push([a, b, common[1]]);
        out[common[1]].push([a, b, common[0]]);
      }
    }
  }
  BR_CACHE[n] = { intrude: out, pairs };
  return BR_CACHE[n];
}

// A cell whose stone would win at once for `side`, or -1.
function winningCell(b, n, side) {
  for (let i = 0; i < n * n; i++) {
    if (b[i]) continue;
    b[i] = side;
    const w = connected(b, n, side);
    b[i] = 0;
    if (w) return i;
  }
  return -1;
}

// Plays the board out at random (saving bridges) from `toMove`; returns the winner. `stamp[cell]`
// gets the order in which each empty cell was filled.
export function playout(b, n, toMove, rng, empties, stamp, bridgeP) {
  const { intrude } = bridges(n);
  const N = n * n;
  for (let i = empties.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = empties[i]; empties[i] = empties[j]; empties[j] = t; }
  let side = toMove, k = 0, ply = 0, reply = -1;
  while (true) {
    let cell = -1;
    if (reply >= 0 && !b[reply]) cell = reply;
    else {
      while (k < empties.length && b[empties[k]]) k++;
      if (k >= empties.length) break;
      cell = empties[k++];
    }
    b[cell] = side;
    stamp[cell] = ply++;
    // the other side saves a bridge this stone intrudes on
    reply = -1;
    const opp = 3 - side;
    if (rng() < bridgeP) {
      for (const [a, c, y] of intrude[cell]) if (b[a] === opp && b[c] === opp && !b[y]) { reply = y; break; }
    }
    side = opp;
  }
  void N;
  return connected(b, n, RED) ? RED : BLUE;
}

function priorsFor(b, n, side, last, P) {
  const nb = neighbours(n);
  const { pairs } = bridges(n);
  const ctr = (n - 1) / 2;
  const pri = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) {
    if (b[i]) continue;
    let p = 0;
    const r = (i / n) | 0, c = i % n;
    // hex distance from the centre
    const dr = r - ctr, dc = c - ctr;
    const dist = (Math.abs(dr) + Math.abs(dc) + Math.abs(dr + dc)) / 2;
    p += P.center * Math.max(0, 1 - dist / n);
    let own = 0, opp = 0;
    for (const j of nb[i]) { if (b[j] === side) own++; else if (b[j]) opp++; }
    if (own) p += P.adjOwn;
    if (opp) p += P.adjOpp;
    for (const [o, x, y] of pairs[i]) if (b[o] === side && !b[x] && !b[y]) { p += P.bridge; break; }
    if (last >= 0 && (nb[last].includes(i) || pairs[last].some((q) => q[0] === i))) p += P.reply;
    // first and last rows are weak early on
    const edge = Math.min(r, c, n - 1 - r, n - 1 - c);
    if (edge === 0) p -= P.edge;
    pri[i] = p;
  }
  return pri;
}

// MCTS with RAVE. Returns the best cell for `side` on board b (0 empty, 1 red, 2 blue).
export function mcts(board, n, side, last, rng, { playouts = 4000, ms = 85 } = {}, P = DEFAULT_P) {
  const N = n * n;
  const clock = globalThis.performance || Date;
  const t0 = clock.now();
  const root = { cell: -1, side: 3 - side, n: 0, w: 0, v: 0, kids: null, an: null, aw: null };
  const work = new Int8Array(N);
  const stamp = new Int32Array(N);
  const empties = [];
  const expand = (node, b) => {
    const toMove = 3 - node.side;
    const pri = priorsFor(b, n, toMove, node.cell >= 0 ? node.cell : last, P);
    node.kids = [];
    for (let i = 0; i < N; i++) if (!b[i]) {
      const v = Math.max(0, Math.min(1, 0.5 + pri[i]));
      node.kids.push({ cell: i, side: toMove, n: P.priorN, w: P.priorN * v, v: 0, kids: null, an: null, aw: null });
    }
    node.an = new Float64Array(N);
    node.aw = new Float64Array(N);
  };
  let it = 0;
  for (; it < playouts; it++) {
    if ((it & 63) === 0 && it && clock.now() - t0 > ms) break;
    for (let i = 0; i < N; i++) work[i] = board[i];
    const path = [root];
    let node = root;
    let depthPly = 0;
    // selection / expansion
    while (true) {
      if (!node.kids) { if (node === root || node.v >= 1) expand(node, work); else break; }
      if (!node.kids.length) break;
      const logN = Math.log(node.n + 1);
      let best = null, bs = -Infinity;
      for (const k of node.kids) {
        const q = k.w / k.n;
        const an = node.an[k.cell];
        let v = q;
        if (an > 0) { const beta = Math.sqrt(P.raveK / (3 * k.n + P.raveK)); v = (1 - beta) * q + beta * (node.aw[k.cell] / an); }
        v += P.c * Math.sqrt(logN / k.n);
        if (v > bs) { bs = v; best = k; }
      }
      node = best;
      work[node.cell] = node.side;
      stamp[node.cell] = -1 - depthPly; // tree moves count for AMAF too
      depthPly++;
      path.push(node);
      if (node.kids === null && node.v < 1) break;
    }
    empties.length = 0;
    for (let i = 0; i < N; i++) if (!work[i]) empties.push(i);
    const toMove = 3 - node.side;
    const winner = playout(work, n, toMove, rng, empties, stamp, P.bridgeP);
    // backup: node.w counts wins for the side that made node's move
    for (let d = 0; d < path.length; d++) {
      const nd = path[d];
      nd.n += 1;
      nd.v += 1;
      if (winner === nd.side) nd.w += 1;
      if (nd.an) {
        const mover = 3 - nd.side; // side to move at nd
        const win = winner === mover ? 1 : 0;
        for (let i = 0; i < N; i++) {
          if (board[i] || work[i] !== mover) continue;
          // only cells played after nd: tree cells deeper than d, or any playout cell
          const s = stamp[i];
          if (s < 0 && -1 - s < d) continue;
          nd.an[i] += 1; nd.aw[i] += win;
        }
      }
    }
  }
  let best = root.kids[0], bn = -1;
  for (const k of root.kids) if (k.v > bn) { bn = k.v; best = k; }
  return { cell: best.cell, playouts: it, value: best.w / best.n };
}

export const LEVEL = {
  easy: { playouts: 120, ms: 25, slip: 0.3 },
  medium: { playouts: 900, ms: 40, slip: 0.06 },
  hard: { playouts: 5000, ms: 72, slip: 0 },
};

// Should blue take over red's first stone? Yes when it sits well inside the board.
export function wantsSwap(board, n) {
  const i = board.findIndex((v) => v);
  if (i < 0) return false;
  const r = (i / n) | 0, c = i % n;
  const edge = Math.min(r, c, n - 1 - r, n - 1 - c);
  // the obtuse corners (top right, bottom left) are strong; the acute ones are weak
  const acute = (r + c < 3) || (2 * (n - 1) - r - c < 3);
  return edge >= 2 || (edge === 1 && !acute);
}

// An opening for red when the opponent may swap: a fair stone on the second line.
function fairOpening(n, rng) {
  const options = [];
  for (let r = 2; r <= n - 3; r++) options.push(r * n + 1, r * n + (n - 2));
  return options[Math.floor(rng() * options.length)];
}

export function chooseCell(view, botId, difficulty = 'medium', rng = Math.random, P = DEFAULT_P) {
  const n = view.size;
  const side = view.red === botId ? RED : BLUE;
  const b = Int8Array.from(view.board);
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const empty = [];
  for (let i = 0; i < n * n; i++) if (!b[i]) empty.push(i);
  if (!empty.length) return -1;
  if (lv.slip && rng() < lv.slip) return empty[Math.floor(rng() * empty.length)];
  const win = winningCell(b, n, side);
  if (win >= 0) return win;
  const block = winningCell(b, n, 3 - side);
  if (block >= 0) return block;
  if (view.moves === 0 && view.swapRule && difficulty !== 'easy') return fairOpening(n, rng);
  const last = view.lastMove && view.lastMove.type === 'place' ? view.lastMove.cell : -1;
  return mcts(b, n, side, last, rng, lv, P).cell;
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.board)) return null;
  const thinkMs = Math.round(Math.min(2000, Math.max(450, 700 + rng() * 800 + (difficulty === 'hard' ? 200 : 0))));
  if (view.canSwap && difficulty !== 'easy' && wantsSwap(view.board, view.size)) return { move: { type: 'swap' }, thinkMs };
  const cell = chooseCell(view, botId, difficulty, rng);
  if (cell < 0) return null;
  return { move: { type: 'place', cell }, thinkMs };
}
