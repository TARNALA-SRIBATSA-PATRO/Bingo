// Chess bot. Alpha-beta search (negamax with principal variation search, iterative deepening,
// transposition table, MVV-LVA + killer + history move ordering, null-move pruning, check
// extension, quiescence on captures) over an evaluation whose weights were learned by self-play
// (tools/train-chess.mjs -> policy.json). Uses only the bot's own view.
//
//   easy   depth 1 + quiescence, 35% of moves picked at random among reasonable ones
//   medium depth 2 multi-PV, sometimes the second-best of near-equal moves
//   hard   iterative deepening inside a time and node budget (well under 400 ms on a phone)

import policy from './policy.json' with { type: 'json' };
import {
  START_FEN, fromFEN, genMoves, makeMove, unmakeMove, makeNull, unmakeNull, inCheck, legalMoves,
  findUci, moveToUci, mFrom, mTo, mPromo, mFlags, F_CAP, PAWN, KING,
} from './core.js';
import { evaluate, N_WEIGHTS, baselineWeights } from './eval.js';

export const TUNED = Array.isArray(policy.weights) && policy.weights.length === N_WEIGHTS ? policy.weights : baselineWeights();

const MATE = 30000;
const MATE_BOUND = MATE - 512;
const INF = 32000;
const VAL = [0, 100, 310, 320, 500, 900, 2000];

const TT_SIZE = 1 << 17, TT_MASK = TT_SIZE - 1;
const ttKey = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE), ttDepth = new Int8Array(TT_SIZE), ttFlag = new Uint8Array(TT_SIZE);
const EXACT = 1, LOWER = 2, UPPER = 3;

const now = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());

function newSearch(pos, W, { maxNodes = 2e6, timeMs = Infinity, hist1 = [], hist2 = [] } = {}) {
  ttKey.fill(0); ttFlag.fill(0);
  return {
    pos, W, nodes: 0, maxNodes, stop: false,
    end: timeMs === Infinity ? Infinity : now() + timeMs,
    killers: new Int32Array(256), history: new Int32Array(16 * 128),
    h1: hist1.slice(), h2: hist2.slice(),
  };
}

function isRepetition(S) {
  const pos = S.pos, n = S.h1.length;
  // h1/h2 hold the hashes of earlier positions; the current one is not in the list.
  const lim = Math.max(0, n - pos.half);
  for (let i = n - 2; i >= lim; i -= 2) if (S.h1[i] === pos.h1 && S.h2[i] === pos.h2) return true;
  return false;
}

function orderScores(S, moves, ttm, ply) {
  const b = S.pos.b, sc = new Int32Array(moves.length);
  const k1 = S.killers[ply * 2], k2 = S.killers[ply * 2 + 1];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m === ttm) sc[i] = 1e7;
    else if (mFlags(m) & F_CAP) sc[i] = 1e6 + VAL[b[mTo(m)] & 7 || PAWN] * 16 - VAL[b[mFrom(m)] & 7] / 8 + (mPromo(m) ? 1e4 : 0);
    else if (mPromo(m)) sc[i] = 9e5 + mPromo(m);
    else if (m === k1) sc[i] = 8e5;
    else if (m === k2) sc[i] = 7.9e5;
    else sc[i] = S.history[b[mFrom(m)] * 128 + mTo(m)];
  }
  return sc;
}

function pickNext(moves, sc, i) {
  let best = i;
  for (let j = i + 1; j < moves.length; j++) if (sc[j] > sc[best]) best = j;
  if (best !== i) {
    const m = moves[i]; moves[i] = moves[best]; moves[best] = m;
    const s = sc[i]; sc[i] = sc[best]; sc[best] = s;
  }
  return moves[i];
}

function tick(S) {
  if ((++S.nodes & 1023) === 0 && (S.nodes >= S.maxNodes || now() > S.end)) S.stop = true;
}

function push(S) { S.h1.push(S.pos.h1); S.h2.push(S.pos.h2); }
function pop(S) { S.h1.pop(); S.h2.pop(); }

function qsearch(S, alpha, beta, ply) {
  tick(S);
  if (S.stop) return 0;
  const pos = S.pos;
  const check = ply < 40 && inCheck(pos);
  let best = -INF;
  if (!check) {
    const stand = evaluate(pos, S.W);
    if (stand >= beta || ply >= 60) return stand;
    if (stand > alpha) alpha = stand;
    best = stand;
  }
  const moves = genMoves(pos, [], !check);
  const sc = orderScores(S, moves, 0, Math.min(ply, 127));
  let legal = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = pickNext(moves, sc, i);
    if (!makeMove(pos, m)) { unmakeMove(pos); continue; }
    legal++;
    const score = -qsearch(S, -beta, -alpha, ply + 1);
    unmakeMove(pos);
    if (S.stop) return 0;
    if (score > best) {
      best = score;
      if (score > alpha) { alpha = score; if (alpha >= beta) break; }
    }
  }
  if (check && !legal) return -MATE + ply;
  return best;
}

function hasPieces(pos) {
  const c = pos.side;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) { sq += 7; continue; }
    const p = pos.b[sq];
    if (p && (p >> 3) === c && (p & 7) !== PAWN && (p & 7) !== KING) return true;
  }
  return false;
}

function search(S, depth, alpha, beta, ply, allowNull) {
  tick(S);
  if (S.stop) return 0;
  const pos = S.pos;
  if (ply > 0 && (pos.half >= 100 || isRepetition(S))) return 0;
  const check = inCheck(pos);
  if (check && ply < 40) depth++;
  if (depth <= 0) return qsearch(S, alpha, beta, ply);
  const pv = beta - alpha > 1;
  const idx = pos.h1 & TT_MASK;
  let ttm = 0;
  if (ttKey[idx] === pos.h2 && ttFlag[idx]) {
    ttm = ttMove[idx];
    if (ttDepth[idx] >= depth && !pv) {
      let s = ttScore[idx];
      if (s > MATE_BOUND) s -= ply; else if (s < -MATE_BOUND) s += ply;
      const f = ttFlag[idx];
      if (f === EXACT || (f === LOWER && s >= beta) || (f === UPPER && s <= alpha)) return s;
    }
  }
  if (allowNull && !check && !pv && depth >= 3 && ply > 0 && hasPieces(pos) && evaluate(pos, S.W) >= beta) {
    push(S); makeNull(pos);
    const s = -search(S, depth - 3, -beta, -beta + 1, ply + 1, false);
    unmakeNull(pos); pop(S);
    if (S.stop) return 0;
    if (s >= beta && s < MATE_BOUND) return beta;
  }
  const moves = genMoves(pos, []);
  const sc = orderScores(S, moves, ttm, Math.min(ply, 127));
  const alpha0 = alpha;
  let best = -INF, bestMove = 0, legal = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = pickNext(moves, sc, i);
    push(S);
    if (!makeMove(pos, m)) { unmakeMove(pos); pop(S); continue; }
    legal++;
    let score;
    if (legal === 1) score = -search(S, depth - 1, -beta, -alpha, ply + 1, true);
    else {
      // Late quiet moves get a reduced null-window look first.
      const quiet = !(mFlags(m) & F_CAP) && !mPromo(m) && !check;
      const r = quiet && depth >= 3 && legal > 4 ? 1 : 0;
      score = -search(S, depth - 1 - r, -alpha - 1, -alpha, ply + 1, true);
      if (score > alpha && (r || score < beta)) score = -search(S, depth - 1, -beta, -alpha, ply + 1, true);
    }
    unmakeMove(pos); pop(S);
    if (S.stop) return 0;
    if (score > best) {
      best = score; bestMove = m;
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (!(mFlags(m) & F_CAP)) {
            const k = Math.min(ply, 127) * 2;
            if (S.killers[k] !== m) { S.killers[k + 1] = S.killers[k]; S.killers[k] = m; }
            S.history[pos.b[mFrom(m)] * 128 + mTo(m)] += depth * depth;
          }
          break;
        }
      }
    }
  }
  if (!legal) return check ? -MATE + ply : 0;
  let st = best;
  if (st > MATE_BOUND) st += ply; else if (st < -MATE_BOUND) st -= ply;
  ttKey[idx] = pos.h2; ttMove[idx] = bestMove; ttScore[idx] = st; ttDepth[idx] = depth;
  ttFlag[idx] = best >= beta ? LOWER : best > alpha0 ? EXACT : UPPER;
  return best;
}

// Score every root move with a full window at `depth` (multi-PV). Returns [{ m, score }] sorted.
export function rootScores(S, depth) {
  const pos = S.pos;
  const out = [];
  for (const m of legalMoves(pos)) {
    push(S); makeMove(pos, m);
    const s = depth <= 1 ? -qsearch(S, -INF, INF, 1) : -search(S, depth - 1, -INF, INF, 1, true);
    unmakeMove(pos); pop(S);
    out.push({ m, score: s });
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}

// Iterative deepening. Returns { move, score, depth, nodes }.
export function think(S, maxDepth = 64) {
  const pos = S.pos;
  const root = legalMoves(pos);
  if (!root.length) return { move: 0, score: 0, depth: 0, nodes: 0 };
  let bestMove = root[0], bestScore = 0, done = 0;
  for (let depth = 1; depth <= maxDepth; depth++) {
    const sc = orderScores(S, root, bestMove, 0);
    let alpha = -INF, iterBest = 0, iterScore = -INF;
    for (let i = 0; i < root.length; i++) {
      const m = pickNext(root, sc, i);
      push(S); makeMove(pos, m);
      let s;
      if (i === 0) s = -search(S, depth - 1, -INF, -alpha, 1, true);
      else {
        s = -search(S, depth - 1, -alpha - 1, -alpha, 1, true);
        if (s > alpha && !S.stop) s = -search(S, depth - 1, -INF, -alpha, 1, true);
      }
      unmakeMove(pos); pop(S);
      if (S.stop) break;
      if (s > iterScore) { iterScore = s; iterBest = m; }
      if (s > alpha) alpha = s;
    }
    // A partial iteration still counts when its first (previous best) move was searched fully.
    if (iterBest) { bestMove = iterBest; bestScore = iterScore; }
    if (S.stop) break;
    done = depth;
    if (Math.abs(bestScore) > MATE_BOUND) break;
  }
  return { move: bestMove, score: bestScore, depth: done, nodes: S.nodes };
}

// Rebuild the position plus its hash history from the view's move list.
export function positionFromView(view) {
  let pos = fromFEN(START_FEN);
  const h1 = [], h2 = [];
  let ok = Array.isArray(view.uci) && view.uci.length < 2000;
  if (ok) {
    for (const u of view.uci) {
      const m = findUci(pos, u);
      if (!m) { ok = false; break; }
      h1.push(pos.h1); h2.push(pos.h2);
      makeMove(pos, m);
    }
    pos.stack.length = 0;
  }
  if (!ok || pos.b.join() !== (fromFEN(view.fen) || pos).b.join()) {
    pos = fromFEN(view.fen);
    return { pos, hist1: [], hist2: [] };
  }
  // Only positions since the last pawn move or capture can repeat.
  const keep = Math.min(pos.half, h1.length);
  return { pos, hist1: h1.slice(h1.length - keep), hist2: h2.slice(h2.length - keep) };
}

const BOOK = {
  '': ['e2e4', 'd2d4', 'c2c4', 'g1f3', 'e2e4', 'd2d4'],
  e2e4: ['e7e5', 'c7c5', 'e7e6', 'c7c6', 'e7e5'],
  d2d4: ['d7d5', 'g8f6', 'e7e6'],
  c2c4: ['e7e5', 'g8f6', 'c7c5'],
  g1f3: ['d7d5', 'g8f6', 'c7c5'],
  'e2e4 e7e5': ['g1f3', 'g1f3', 'f1c4', 'b1c3'],
  'e2e4 c7c5': ['g1f3', 'b1c3'],
  'e2e4 e7e6': ['d2d4'],
  'e2e4 c7c6': ['d2d4'],
  'd2d4 d7d5': ['c2c4', 'g1f3', 'c1f4'],
  'd2d4 g8f6': ['c2c4', 'g1f3'],
  'd2d4 e7e6': ['c2c4', 'e2e4'],
  'c2c4 e7e5': ['b1c3', 'g2g3'],
  'c2c4 g8f6': ['b1c3', 'g1f3'],
  'g1f3 d7d5': ['d2d4', 'g2g3'],
  'e2e4 e7e5 g1f3': ['b8c6', 'b8c6', 'g8f6'],
  'e2e4 c7c5 g1f3': ['d7d6', 'b8c6', 'e7e6'],
  'd2d4 d7d5 c2c4': ['e7e6', 'c7c6', 'd5c4'],
  'd2d4 g8f6 c2c4': ['e7e6', 'g7g6'],
  'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
};

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(Math.max(0, Number(rng()) || 0) * arr.length))];

// Choose a move for `pos` (used by botMove, the tests and the trainer).
export function chooseMove(pos, difficulty, rng, { W = TUNED, hist1 = [], hist2 = [], timeMs, maxNodes, uci = null } = {}) {
  if (uci && uci.length < 4 && rng() < 0.85) {
    const opts = BOOK[uci.join(' ')];
    if (opts) {
      const m = findUci(pos, pick(opts, rng));
      if (m) return { move: m, score: 0, depth: 0, nodes: 0, book: true };
    }
  }
  if (difficulty === 'easy') {
    const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 60000 });
    const all = rootScores(S, 1);
    const best = all[0];
    if (all.length > 1 && rng() < 0.35) {
      const ok = all.filter((x) => x.score >= best.score - 250 && x.score > -MATE_BOUND);
      const c = pick(ok.length ? ok : all, rng);
      return { move: c.m, score: c.score, depth: 1, nodes: S.nodes };
    }
    return { move: best.m, score: best.score, depth: 1, nodes: S.nodes };
  }
  if (difficulty === 'medium') {
    const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 120000, timeMs: timeMs ?? Infinity });
    const all = rootScores(S, 2);
    const best = all[0];
    if (all.length > 1 && rng() < 0.15) {
      const near = all.filter((x) => x.score >= best.score - 80);
      const c = pick(near, rng);
      return { move: c.m, score: c.score, depth: 2, nodes: S.nodes };
    }
    return { move: best.m, score: best.score, depth: 2, nodes: S.nodes };
  }
  const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 400000, timeMs: timeMs ?? 280 });
  return think(S);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const t0 = now();
  const built = positionFromView(view);
  const pos = built.pos;
  if (!pos || !legalMoves(pos).length) return null;
  const left = view.clock && view.clock.remaining ? Number(view.clock.remaining[botId]) || 0 : 60000;
  const timeMs = left < 10000 ? 60 : left < 30000 ? 140 : 280;
  const diff = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
  const r = chooseMove(pos, diff, rng, { hist1: built.hist1, hist2: built.hist2, timeMs, uci: view.uci });
  const oppId = view.players.find((p) => p !== botId);
  let move;
  // A pending draw offer: accept when clearly worse, otherwise just play on (which declines it).
  if (view.drawOffer === oppId && !r.book && r.score <= (diff === 'easy' ? -60 : -180)) move = { type: 'accept-draw' };
  else {
    const m = r.move;
    move = { type: 'move', from: moveToUci(m).slice(0, 2), to: moveToUci(m).slice(2, 4) };
    if (mPromo(m)) move.promo = 'pnbrqk'[mPromo(m) - 1];
  }
  const compute = Math.round(now() - t0);
  let pause = 300 + Number(rng()) * 1200;
  if ((view.uci || []).length < 4) pause = 250 + Number(rng()) * 450;
  if (left < 30000) pause = 80 + Number(rng()) * 300;
  if (left < 10000) pause = Number(rng()) * 80;
  const thinkMs = Math.max(0, Math.min(Math.round(compute + pause), Math.max(0, left - 1500)));
  return { move, thinkMs };
}
