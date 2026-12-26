// Xiangqi bot. Alpha-beta search (negamax with principal variation search, iterative deepening,
// transposition table, MVV-LVA + killer + history move ordering, null-move pruning, check
// extension, quiescence on captures, repetition awareness) over an evaluation whose weights were
// learned by self-play (tools/train-xiangqi.mjs -> policy.json). Uses only the bot's own view.
//
//   easy   depth 1 + quiescence, 35% of moves picked at random among reasonable ones
//   medium depth 2 multi-PV inside ~40 ms, sometimes a near-equal second choice
//   hard   iterative deepening inside ~85 ms of compute

import policy from './policy.json' with { type: 'json' };
import {
  START_FEN, fromFEN, genMoves, makeMove, unmakeMove, makeNull, unmakeNull, inCheck, legalMoves,
  findIccs, moveToIccs, mFrom, mTo, ROOK, HORSE, CANNON, boardFEN,
} from './core.js';
import { evaluate, N_WEIGHTS, baselineWeights } from './eval.js';

export const TUNED = Array.isArray(policy.weights) && policy.weights.length === N_WEIGHTS ? policy.weights : baselineWeights();

const MATE = 30000;
const MATE_BOUND = MATE - 512;
const INF = 32000;
const VAL = [0, 2000, 200, 200, 400, 900, 450, 100];

const TT_SIZE = 1 << 16, TT_MASK = TT_SIZE - 1;
const ttKey = new Int32Array(TT_SIZE), ttMove = new Int32Array(TT_SIZE);
const ttScore = new Int16Array(TT_SIZE), ttDepth = new Int8Array(TT_SIZE), ttFlag = new Uint8Array(TT_SIZE);
const EXACT = 1, LOWER = 2, UPPER = 3;

const now = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());

export function newSearch(pos, W, { maxNodes = 2e6, timeMs = Infinity, hist1 = [], hist2 = [] } = {}) {
  ttKey.fill(0); ttFlag.fill(0);
  return {
    pos, W, nodes: 0, maxNodes, stop: false,
    end: timeMs === Infinity ? Infinity : now() + timeMs,
    killers: new Int32Array(256), history: new Int32Array(16 * 90),
    h1: hist1.slice(), h2: hist2.slice(),
  };
}

function isRepetition(S) {
  const pos = S.pos, n = S.h1.length;
  const lim = Math.max(0, n - pos.half);
  for (let i = n - 2; i >= lim; i -= 2) if (S.h1[i] === pos.h1 && S.h2[i] === pos.h2) return true;
  return false;
}

function orderScores(S, moves, ttm, ply) {
  const b = S.pos.b, sc = new Int32Array(moves.length);
  const k1 = S.killers[ply * 2], k2 = S.killers[ply * 2 + 1];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const cap = b[mTo(m)];
    if (m === ttm) sc[i] = 1e7;
    else if (cap) sc[i] = 1e6 + VAL[cap & 7] * 16 - VAL[b[mFrom(m)] & 7] / 8;
    else if (m === k1) sc[i] = 8e5;
    else if (m === k2) sc[i] = 7.9e5;
    else sc[i] = S.history[b[mFrom(m)] * 90 + mTo(m)];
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
  if ((++S.nodes & 511) === 0 && (S.nodes >= S.maxNodes || now() > S.end)) S.stop = true;
}

function push(S) { S.h1.push(S.pos.h1); S.h2.push(S.pos.h2); }
function pop(S) { S.h1.pop(); S.h2.pop(); }

function qsearch(S, alpha, beta, ply) {
  tick(S);
  if (S.stop) return 0;
  const pos = S.pos;
  const check = ply < 24 && inCheck(pos);
  let best = -INF;
  if (!check) {
    const stand = evaluate(pos, S.W);
    if (stand >= beta || ply >= 40) return stand;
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
  // In check with no move: mated (stalemate is also a loss in xiangqi, but only checked in search).
  if (check && !legal) return -MATE + ply;
  return best;
}

function hasPieces(pos) {
  const c = pos.side;
  for (let sq = 0; sq < 90; sq++) {
    const p = pos.b[sq];
    if (p && (p >> 3) === c) { const t = p & 7; if (t === ROOK || t === HORSE || t === CANNON) return true; }
  }
  return false;
}

function search(S, depth, alpha, beta, ply, allowNull) {
  tick(S);
  if (S.stop) return 0;
  const pos = S.pos;
  const check = inCheck(pos);
  if (ply > 0 && pos.half >= 120) return 0;
  // A repeated position: a draw, except that repeating with checks loses for the checker.
  if (ply > 0 && isRepetition(S)) return check ? 600 : 0;
  if (check && ply < 30) depth++;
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
    const cap = pos.b[mTo(m)];
    push(S);
    if (!makeMove(pos, m)) { unmakeMove(pos); pop(S); continue; }
    legal++;
    let score;
    if (legal === 1) score = -search(S, depth - 1, -beta, -alpha, ply + 1, true);
    else {
      const quiet = !cap && !check;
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
          if (!cap) {
            const k = Math.min(ply, 127) * 2;
            if (S.killers[k] !== m) { S.killers[k + 1] = S.killers[k]; S.killers[k] = m; }
            S.history[pos.b[mFrom(m)] * 90 + mTo(m)] += depth * depth;
          }
          break;
        }
      }
    }
  }
  // No legal move: checkmate or stalemate, both lost for the side to move.
  if (!legal) return -MATE + ply;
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
    if (iterBest) { bestMove = iterBest; bestScore = iterScore; }
    if (S.stop) break;
    done = depth;
    if (Math.abs(bestScore) > MATE_BOUND) break;
  }
  return { move: bestMove, score: bestScore, depth: done, nodes: S.nodes };
}

// Rebuild the position plus its hash history from the view's move list (falls back to the FEN).
export function positionFromView(view) {
  let pos = fromFEN(START_FEN);
  const h1 = [], h2 = [];
  let ok = Array.isArray(view.moves) && view.moves.length < 3000;
  if (ok) {
    for (const u of view.moves) {
      const m = findIccs(pos, u);
      if (!m) { ok = false; break; }
      h1.push(pos.h1); h2.push(pos.h2);
      makeMove(pos, m);
    }
    pos.stack.length = 0;
  }
  const fenPos = fromFEN(view.fen);
  if (!ok || !fenPos || boardFEN(pos) !== boardFEN(fenPos) || pos.side !== fenPos.side) {
    return { pos: fenPos, hist1: [], hist2: [] };
  }
  const keep = Math.min(pos.half, h1.length);
  return { pos, hist1: h1.slice(h1.length - keep), hist2: h2.slice(h2.length - keep) };
}

const BOOK = {
  '': ['h2e2', 'b2e2', 'h0g2', 'c3c4', 'g3g4', 'b0c2', 'c0e2'],
  h2e2: ['h9g7', 'b9c7', 'h7e7', 'b7e7'],
  b2e2: ['h9g7', 'b9c7', 'b7e7'],
  h0g2: ['h9g7', 'c6c5', 'g6g5'],
  c3c4: ['g6g5', 'c6c5', 'h9g7'],
  g3g4: ['c6c5', 'g6g5', 'b9c7'],
  b0c2: ['h9g7', 'c6c5'],
  c0e2: ['h9g7', 'g6g5', 'b9c7'],
  'h2e2 h9g7': ['h0g2', 'h0g2', 'i0h0'],
  'h2e2 b9c7': ['h0g2', 'b0c2'],
  'b2e2 h9g7': ['b0c2', 'h0g2'],
};

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(Math.max(0, Number(rng()) || 0) * arr.length))];

export function chooseMove(pos, difficulty, rng, { W = TUNED, hist1 = [], hist2 = [], timeMs, maxNodes, moves = null } = {}) {
  if (moves && moves.length < 3 && rng() < 0.85) {
    const opts = BOOK[moves.join(' ')];
    if (opts) {
      const m = findIccs(pos, pick(opts, rng));
      if (m) return { move: m, score: 0, depth: 0, nodes: 0, book: true };
    }
  }
  if (difficulty === 'easy') {
    const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 30000, timeMs: timeMs ?? 60 });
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
    const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 60000, timeMs: timeMs ?? 40 });
    const all = rootScores(S, 2);
    if (S.stop) {
      // Out of time: fall back to a short iterative search for a sound move.
      const S2 = newSearch(pos, W, { hist1, hist2, maxNodes: 20000, timeMs: 30 });
      return think(S2, 2);
    }
    const best = all[0];
    if (all.length > 1 && rng() < 0.15) {
      const near = all.filter((x) => x.score >= best.score - 60);
      const c = pick(near, rng);
      return { move: c.m, score: c.score, depth: 2, nodes: S.nodes };
    }
    return { move: best.m, score: best.score, depth: 2, nodes: S.nodes };
  }
  const S = newSearch(pos, W, { hist1, hist2, maxNodes: maxNodes ?? 400000, timeMs: timeMs ?? 85 });
  return think(S);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const t0 = now();
  const built = positionFromView(view);
  const pos = built.pos;
  if (!pos || !legalMoves(pos).length) return null;
  const left = view.clock && view.clock.remaining ? Number(view.clock.remaining[botId]) || 0 : 60000;
  const diff = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
  const timeMs = diff === 'hard' ? (left < 10000 ? 40 : 85) : undefined;
  const r = chooseMove(pos, diff, rng, { hist1: built.hist1, hist2: built.hist2, timeMs, moves: view.moves });
  const oppId = (view.players || []).find((p) => p !== botId);
  let move;
  if (view.drawOffer === oppId && !r.book && r.score <= (diff === 'easy' ? -60 : -180)) move = { type: 'accept-draw' };
  else {
    const u = moveToIccs(r.move);
    move = { type: 'move', from: u.slice(0, 2), to: u.slice(2, 4) };
  }
  const compute = Math.round(now() - t0);
  let pause = 300 + Number(rng()) * 1200;
  if ((view.moves || []).length < 4) pause = 250 + Number(rng()) * 450;
  if (left < 30000) pause = 80 + Number(rng()) * 300;
  if (left < 10000) pause = Number(rng()) * 80;
  const thinkMs = Math.max(0, Math.min(Math.round(compute + pause), Math.max(0, left - 1500)));
  return { move, thinkMs };
}
