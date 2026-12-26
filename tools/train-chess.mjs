// Offline self-play training for the chess bot's evaluation weights.
//
//   node tools/train-chess.mjs [generations=3] [gamesPerGeneration=900]
//
// Texel-style reinforcement from self-play: every generation, the current weights play games
// against themselves (short searches, randomised openings, worker threads). Each quiet position
// from those games is labelled with the final result, and the weights are fitted by gradient
// descent (Adam) so that sigmoid(eval / 400 * K) predicts the result. The next generation plays
// with the improved weights, so its games (and labels) are better.
//
// Generation 0 starts from the untuned baseline: classic material values and every positional
// weight zero (piece-square tables, mobility, pawn structure, king shield, rooks, tempo).
// Writes games/chess/policy.json and prints a seeded match of tuned vs baseline weights.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { START_FEN, fromFEN, toFEN, legalMoves, makeMove, unmakeMove, inCheck, mFlags, F_CAP, insufficientMaterial, repetitionKey } from '../games/chess/core.js';
import { evaluate, baselineWeights, materialBalance, N_WEIGHTS, MAT_MG, MAT_EG } from '../games/chess/eval.js';
import { chooseMove } from '../games/chess/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'chess', 'policy.json');

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One game between weight sets (white, black). Returns { result (white POV 1/0.5/0), fens }.
// Openings: `randomPlies` random legal moves first, so games differ.
export function playGame(Ww, Wb, rng, { nodes = 2500, randomPlies = 8, maxPlies = 220, record = false, difficulty = 'hard' } = {}) {
  const pos = fromFEN(START_FEN);
  const reps = new Map();
  const h1 = [], h2 = [];
  const fens = [];
  let result = null;
  let bigScore = 0;
  for (let ply = 0; ply < maxPlies; ply++) {
    const legal = legalMoves(pos);
    if (!legal.length) { result = inCheck(pos) ? (pos.side === 0 ? 0 : 1) : 0.5; break; }
    if (insufficientMaterial(pos) || pos.half >= 100) { result = 0.5; break; }
    const key = repetitionKey(pos);
    const n = (reps.get(key) || 0) + 1;
    reps.set(key, n);
    if (n >= 3) { result = 0.5; break; }
    let m;
    if (ply < randomPlies) m = legal[Math.floor(rng() * legal.length)];
    else {
      const W = pos.side === 0 ? Ww : Wb;
      const r = chooseMove(pos, difficulty, rng, { W, hist1: h1, hist2: h2, maxNodes: nodes, timeMs: Infinity });
      m = r.move;
      // Adjudicate clearly decided games early (score from the side to move).
      const white = pos.side === 0 ? r.score : -r.score;
      bigScore = Math.abs(white) > 900 ? bigScore + Math.sign(white) : 0;
      if (Math.abs(bigScore) >= 6) { result = bigScore > 0 ? 1 : 0; break; }
      if (record && ply >= 10 && !inCheck(pos) && !(mFlags(m) & F_CAP)) fens.push(toFEN(pos));
    }
    h1.push(pos.h1); h2.push(pos.h2);
    makeMove(pos, m);
    pos.stack.length = 0;
    if (pos.half === 0) { h1.length = 0; h2.length = 0; }
  }
  if (result === null) {
    const mat = materialBalance(pos);
    result = mat >= 300 ? 1 : mat <= -300 ? 0 : 0.5;
  }
  return { result, fens };
}

if (!isMainThread) {
  const { W, games, seed, nodes } = workerData;
  const rng = mulberry32(seed);
  const out = [];
  for (let g = 0; g < games; g++) {
    const r = playGame(W, W, rng, { nodes, record: true });
    out.push(r);
  }
  parentPort.postMessage(out);
}

function selfPlay(W, games, seed, nodes) {
  const threads = Math.max(1, Math.min(os.cpus().length - 1, 11));
  const per = Math.ceil(games / threads);
  return Promise.all(Array.from({ length: threads }, (_, i) => new Promise((res, rej) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { W, games: per, seed: seed * 1000 + i + 1, nodes } });
    w.once('message', res); w.once('error', rej);
  }))).then((parts) => parts.flat());
}

// Sparse feature vectors (white POV) for the fitting step.
function buildData(samples) {
  const feat = new Float64Array(N_WEIGHTS);
  const zero = new Array(N_WEIGHTS).fill(0);
  const rows = [];
  for (const { fen, r } of samples) {
    const pos = fromFEN(fen);
    feat.fill(0);
    evaluate(pos, zero, feat);
    const idx = [], val = [];
    for (let i = 0; i < N_WEIGHTS; i++) if (feat[i] !== 0) { idx.push(i); val.push(feat[i]); }
    rows.push({ idx: Int16Array.from(idx), val: Float32Array.from(val), r });
  }
  return rows;
}

const sig = (x) => 1 / (1 + Math.exp(-x));
function loss(rows, W, K) {
  let L = 0;
  for (const row of rows) {
    let e = 0;
    for (let j = 0; j < row.idx.length; j++) e += W[row.idx[j]] * row.val[j];
    const d = row.r - sig((K * e) / 400);
    L += d * d;
  }
  return L / rows.length;
}

function fit(rows, W0, K, epochs = 400) {
  const W = Float64Array.from(W0);
  const m = new Float64Array(N_WEIGHTS), v = new Float64Array(N_WEIGHTS), g = new Float64Array(N_WEIGHTS);
  const lr = 2, b1 = 0.9, b2 = 0.999, lambda = 2e-6;
  for (let ep = 1; ep <= epochs; ep++) {
    g.fill(0);
    for (const row of rows) {
      let e = 0;
      for (let j = 0; j < row.idx.length; j++) e += W[row.idx[j]] * row.val[j];
      const s = sig((K * e) / 400);
      const coef = (-2 * (row.r - s) * s * (1 - s) * K) / 400;
      for (let j = 0; j < row.idx.length; j++) g[row.idx[j]] += coef * row.val[j];
    }
    for (let i = 0; i < N_WEIGHTS; i++) {
      const isMat = (i >= MAT_MG && i < MAT_EG + 5);
      const gi = g[i] / rows.length + (isMat ? 0 : lambda * W[i]);
      m[i] = b1 * m[i] + (1 - b1) * gi;
      v[i] = b2 * v[i] + (1 - b2) * gi * gi;
      W[i] -= (lr * (m[i] / (1 - b1 ** ep))) / (Math.sqrt(v[i] / (1 - b2 ** ep)) + 1e-12);
    }
  }
  return Array.from(W, (x) => Math.round(x));
}

// Seeded match: each random opening is played twice with colours swapped.
export function match(Wa, Wb, pairs, seed, nodes = 3000) {
  const rng = mulberry32(seed);
  let a = 0;
  for (let i = 0; i < pairs; i++) {
    const s = Math.floor(rng() * 2 ** 31);
    a += playGame(Wa, Wb, mulberry32(s), { nodes, randomPlies: 6 }).result;
    a += 1 - playGame(Wb, Wa, mulberry32(s), { nodes, randomPlies: 6 }).result;
  }
  return a / (pairs * 2);
}

async function main() {
  const gens = Number(process.argv[2]) || 3;
  const games = Number(process.argv[3]) || 900;
  let W = baselineWeights();
  const t0 = Date.now();
  let pool = [];
  for (let gen = 1; gen <= gens; gen++) {
    const res = await selfPlay(W, games, gen, 2500);
    const samples = [];
    for (const g of res) for (const fen of g.fens) samples.push({ fen, r: g.result });
    // Keep the previous generation's positions too, at most 250k in all.
    pool = pool.concat(samples).slice(-250000);
    const rows = buildData(pool);
    let K = 1, bestL = Infinity;
    for (const k of [0.6, 0.8, 1, 1.2, 1.5]) { const L = loss(rows, W, k); if (L < bestL) { bestL = L; K = k; } }
    const before = loss(rows, W, K);
    W = fit(rows, W, K);
    const after = loss(rows, W, K);
    const wins = res.filter((g) => g.result === 1).length, draws = res.filter((g) => g.result === 0.5).length;
    console.log(`gen ${gen}: ${res.length} games (W ${wins} D ${draws} L ${res.length - wins - draws}), ${samples.length} new positions, pool ${rows.length}, K ${K}, loss ${before.toFixed(5)} -> ${after.toFixed(5)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  const policy = { version: 1, trainedAt: new Date().toISOString().slice(0, 10), method: 'texel self-play', generations: gens, gamesPerGeneration: games, weights: W };
  fs.writeFileSync(OUT, JSON.stringify(policy) + '\n');
  console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
  console.log('material mg', W.slice(0, 5).join(' '), 'eg', W.slice(5, 10).join(' '));
  const score = match(W, baselineWeights(), 30, 77);
  console.log(`tuned vs baseline over 60 games: ${(score * 100).toFixed(1)}%`);
}

if (isMainThread && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
