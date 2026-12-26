// Go bot. Monte Carlo tree search (UCT selection blended with RAVE/AMAF values and pattern priors)
// over a fast padded board (engine.js). Playouts are pattern based: capture or save a group in atari
// next to the last move, then classic 3x3 shapes next to it, otherwise a random move that never fills
// its own eye and usually avoids self-atari. The playout probabilities and the tree priors in
// policy.json are tuned by self-play (tools/train-go.mjs). Fixed playout budgets keep a move under
// 100 ms; medium and easy use fewer playouts and noise. Uses only the bot's own view, and never plays a
// point the view lists as forbidden by superko.

import policy from './policy.json' with { type: 'json' };
import { FastBoard, patternTable, estimateDead, mulberry32 } from './engine.js';
import { hashBoard, seedOf } from './index.js';

export const DEFAULT_PARAMS = policy.params;

// Playouts per move by board size.
export const BUDGET = {
  hard: { 9: 400, 13: 160 },
  medium: { 9: 120, 13: 50 },
  easy: { 9: 24, 13: 12 },
};

// Search from `board` (plain 0/1/2 array) with `toMove` to play. Returns
// { best, winrate, own (Float64Array per index, +1 black), kids: [{ at, n, q }] } or null when there is no move.
export function search(board, n, toMove, opts) {
  const { playouts, rng, P = DEFAULT_PARAMS, last = -1, forbidden = [], komi = 7.5, maxMs = 60 } = opts;
  const clock = typeof performance !== 'undefined' ? () => performance.now() : () => 0;
  const t0 = clock();
  const root = new FastBoard(n).load(board);
  const fb = new FastBoard(n);
  const tab = patternTable();
  const buf = new Int16Array(64);
  const amaf = new Uint8Array(root.S);
  const own = new Float64Array(n * n);
  const lastP = last >= 0 ? root.pt(last) : -1;
  const forb = new Set(forbidden.map((i) => root.pt(i)));

  function expand(node, b, c, lastMove, isRoot) {
    const kids = [];
    const urgent = new Set();
    if (lastMove >= 0) { const k = b.urgent(lastMove, c, buf); for (let j = 0; j < k; j++) urgent.add(buf[j]); }
    for (const p of b.inside) {
      if (b.color[p] !== 0 || !b.isLegal(p, c) || b.isEye(p, c)) continue;
      if (isRoot && forb.has(p)) continue;
      let pn = P.prEven, pw = P.prEven * 0.5;
      if (urgent.has(p)) { pn += P.prCap; pw += P.prCap; }
      if (tab[b.code3(p)]) { pn += P.prPat; pw += P.prPat; }
      if (b.selfAtari(p, c)) pn += P.prSA;
      if (lastMove >= 0) {
        const dr = Math.abs(((p / b.W) | 0) - ((lastMove / b.W) | 0)), dc = Math.abs((p % b.W) - (lastMove % b.W));
        if (dr <= 1 && dc <= 1) { pn += P.prNear; pw += P.prNear; }
      }
      // Empty area: the first two lines are slow, the third line is a good extension.
      const r = ((p / b.W) | 0) - 1, cc = (p % b.W) - 1;
      const line = Math.min(r, cc, n - 1 - r, n - 1 - cc);
      if (line <= 2) {
        let alone = true;
        for (let dr = -3; dr <= 3 && alone; dr++) for (let dc = -3; dc <= 3; dc++) {
          if (Math.abs(dr) + Math.abs(dc) > 3) continue;
          const rr = r + dr, c2 = cc + dc;
          if (rr < 0 || c2 < 0 || rr >= n || c2 >= n) continue;
          if (b.color[(rr + 1) * b.W + c2 + 1]) { alone = false; break; }
        }
        if (alone) { if (line <= 1) pn += P.prEmpty; else { pn += P.prEmpty; pw += P.prEmpty; } }
      }
      kids.push({ mv: p, col: c, n: pn, w: pw, rn: pn, rw: pw, v: 0, kids: null });
    }
    node.kids = kids;
  }

  function pick(node) {
    let best = null, bv = -Infinity;
    for (const k of node.kids) {
      const q = k.w / k.n, rq = k.rw / k.rn;
      const beta = k.rn / (k.rn + k.n + (k.rn * k.n) / P.raveEq);
      const val = (1 - beta) * q + beta * rq;
      if (val > bv) { bv = val; best = k; }
    }
    return best;
  }

  const rootNode = { mv: -1, col: 3 - toMove, n: 0, w: 0, rn: 0, rw: 0, v: 0, kids: null };
  expand(rootNode, root, toMove, lastP, true);
  if (!rootNode.kids.length) return null;
  const path = [];
  let done = 0;
  for (let it = 0; it < playouts; it++) {
    // Safety on a busy machine: the budget is fixed, but a move never runs much past maxMs.
    if ((it & 15) === 15 && maxMs && clock() - t0 > maxMs) break;
    done++;
    fb.copyFrom(root);
    amaf.fill(0);
    path.length = 0;
    path.push(rootNode);
    let node = rootNode, c = toMove, lm = lastP;
    while (node.kids && node.kids.length) {
      const k = pick(node);
      fb.play(k.mv, c);
      if (!amaf[k.mv]) amaf[k.mv] = c;
      path.push(k);
      node = k; lm = k.mv; c = 3 - c;
      if (!node.kids) {
        if (node.v >= P.expand) {
          expand(node, fb, c, lm, false);
          if (node.kids.length) continue;
        }
        break;
      }
    }
    const diff = fb.playout(c, lm, rng, P, amaf, buf) - komi;
    const winner = diff > 0 ? 1 : 2;
    for (let i = 0; i < n * n; i++) { const o = fb.ownerOf(root.inside[i]); if (o === 1) own[i]++; else if (o === 2) own[i]--; }
    for (let j = 0; j < path.length; j++) {
      const nd = path[j];
      nd.n++; nd.v++;
      if (winner === nd.col) nd.w++;
      if (nd.kids) for (const k of nd.kids) {
        if (amaf[k.mv] === k.col) { k.rn++; if (winner === k.col) k.rw++; }
      }
    }
  }
  for (let i = 0; i < n * n; i++) own[i] /= done || 1;
  let best = rootNode.kids[0];
  for (const k of rootNode.kids) if (k.v > best.v || (k.v === best.v && k.w / k.n > best.w / best.n)) best = k;
  return {
    best: root.idx(best.mv),
    winrate: best.w / best.n,
    own,
    kids: rootNode.kids.map((k) => ({ at: root.idx(k.mv), n: k.v, q: k.n ? k.w / k.n : 0 })),
  };
}

// Expected area margin for `me` from an ownership map (komi counted for white).
function margin(own, me, komi) {
  let s = 0;
  for (let i = 0; i < own.length; i++) s += own[i];
  s -= komi;
  return me === 1 ? s : -s;
}

const LEVEL = {
  easy: { noise: 0.25, random: 0.3 },
  medium: { noise: 0.08, random: 0.06 },
  hard: { noise: 0, random: 0 },
};

function think(rng, base) { return Math.round(Math.min(2200, Math.max(450, base + rng() * 800))); }

// Score phase: accept when the marks match our own estimate, otherwise flip one differing chain.
function scoreMove(view, botId, rng) {
  if (view.accepted?.[botId]) return null;
  const mine = estimateDead(view.board, view.size, seedOf(hashBoard(view.board)));
  const a = new Set(mine), b = new Set(view.dead || []);
  const diff = [...a].filter((i) => !b.has(i)).concat([...b].filter((i) => !a.has(i)));
  if (!diff.length) return { move: { type: 'accept' }, thinkMs: think(rng, 700) };
  return { move: { type: 'toggle', at: Math.min(...diff) }, thinkMs: think(rng, 900) };
}


// tune (training only): { P: params, playouts }.
export function botMove(view, botId, difficulty = 'medium', rng = Math.random, tune = null) {
  if (!view || !view.players?.includes(botId)) return null;
  if (view.phase === 'score') return scoreMove(view, botId, rng);
  if (view.phase !== 'play' || view.turn !== botId) return null;
  const n = view.size;
  const me = view.colors[botId];
  const lv = LEVEL[difficulty] || LEVEL.medium;
  const budget = tune?.playouts || (BUDGET[difficulty] || BUDGET.medium)[n] || 100;
  const last = view.lastMove && view.lastMove.type === 'play' ? view.lastMove.at : -1;
  const forbidden = view.forbidden || [];
  const pass = (ms = 600) => ({ move: { type: 'pass' }, thinkMs: think(rng, ms) });
  const res = search(view.board, n, me, { playouts: budget, rng, last, forbidden, komi: view.komi ?? 7.5, P: tune?.P || DEFAULT_PARAMS, maxMs: tune ? 0 : 60 });
  if (!res) return pass();
  const m = margin(res.own, me, view.komi ?? 7.5);
  const oppPassed = view.passes === 1 && view.lastMove?.type === 'pass';
  // Opponent passed and we are ahead: pass too.
  if (oppPassed && m > 0.5) return pass();
  // Nothing useful left: every candidate lies in settled territory.
  const settled = res.kids.every((k) => Math.abs(res.own[k.at]) > 0.9);
  if (settled && view.moves > n * 2) return pass();
  // Hopeless late in the game: resign (hard only, so weaker levels play it out).
  if (difficulty === 'hard' && view.moves > n * n * 0.6 && res.winrate < 0.04 && m < -n * 1.5) {
    return { move: { type: 'resign' }, thinkMs: think(rng, 900) };
  }
  let at = res.best;
  if (lv.random && rng() < lv.random) {
    // A plausible but unsearched move: any searched candidate, weighted towards the visited ones.
    const ks = res.kids;
    at = ks[Math.min(ks.length - 1, (rng() * ks.length) | 0)].at;
  } else if (lv.noise) {
    let bv = -Infinity;
    for (const k of res.kids) {
      const v = (k.n + 1) * (1 + (rng() - 0.5) * 2 * lv.noise * 4);
      if (v > bv) { bv = v; at = k.at; }
    }
  }
  return { move: { type: 'play', at }, thinkMs: think(rng, difficulty === 'hard' ? 900 : 700) };
}

// Uniform random legal move that does not fill its own eye (baseline for tests and training).
export function randomMove(view, botId, rng) {
  if (view.phase === 'score') return { move: { type: 'accept' } };
  const n = view.size, me = view.colors[botId];
  const b = new FastBoard(n).load(view.board);
  const forb = new Set(view.forbidden || []);
  const cand = [];
  for (let i = 0; i < n * n; i++) {
    const p = b.pt(i);
    if (b.isLegal(p, me) && !b.isEye(p, me) && !forb.has(i)) cand.push(i);
  }
  if (!cand.length) return { move: { type: 'pass' } };
  return { move: { type: 'play', at: cand[(rng() * cand.length) | 0] } };
}

export { mulberry32 };
