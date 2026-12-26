#!/usr/bin/env node
/**
 * train-callbreak.mjs
 * Fits the Call Break bot's bid model by self-play and writes games/callbreak/policy.json.
 *
 * Each iteration plays seeded rounds with four bots (medium play, current bid model), records the
 * hand features at the deal and the tricks each hand actually took, and refits the linear trick
 * estimate by ridge least squares (minimising the squared bid error). It then picks the rounding
 * offset that maximises the mean round score (bid + 0.1 per extra trick, minus the bid when short)
 * over the recorded hands. A few iterations let bids and play settle together.
 *
 * Then it learns the hard bot's own rounding offset: it plays rounds with one hard bot (fixed
 * sample count, so it is reproducible) against three medium bots, in worker threads, records the
 * hard seat's hand estimate and tricks taken, and picks the offset with the best mean round score.
 *
 * Usage: node tools/train-callbreak.mjs [--rounds 6000] [--iters 3] [--seed 11] [--hardRounds 1600]
 *        [--hardIters 2] [--hardSamples 40] [--threads 8] [--out path]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import rules from '../games/callbreak/index.js';
import { botMove, features, estimateTricks, setBidModel, getBidModel, F } from '../games/callbreak/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { rounds: 6000, iters: 3, seed: 11, hardRounds: 1600, hardIters: 2, hardSamples: 40, threads: Math.min(8, os.cpus().length), out: path.join(here, '..', 'games', 'callbreak', 'policy.json') };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = k === 'out' ? process.argv[i + 1] : Number(process.argv[i + 1]);
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = ['a', 'b', 'c', 'd'];

// One round with four medium bots; returns [{ f, won }].
function playRound(rng) {
  let s = rules.setup({ players: P, options: { rounds: 3 }, rng, now: 0 });
  const feats = Object.fromEntries(P.map(id => [id, features(s.hands[id])]));
  while (s.phase === 'bid' || s.phase === 'play' || s.phase === 'trick') {
    if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const b = botMove(rules.view(s, id), id, 'medium', rng);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
  }
  return P.map(id => ({ f: feats[id], won: s.won[id] }));
}

// Solve (X'X + lambda I) w = X'y by Gaussian elimination.
function ridge(rows, lambda = 1) {
  const A = Array.from({ length: F }, () => new Array(F).fill(0));
  const b = new Array(F).fill(0);
  for (const { f, won } of rows) for (let i = 0; i < F; i++) { b[i] += f[i] * won; for (let j = 0; j < F; j++) A[i][j] += f[i] * f[j]; }
  for (let i = 1; i < F; i++) A[i][i] += lambda;
  for (let c = 0; c < F; c++) {
    let p = c; for (let r = c + 1; r < F; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < F; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < F; j++) A[r][j] -= k * A[c][j]; b[r] -= k * b[c]; }
  }
  return b.map((v, i) => v / A[i][i]);
}
const pts = (bid, won) => (won >= bid ? bid + (won - bid) / 10 : -bid);

// One round, hard bot in seat `hs` vs three medium bots; returns the hard seat's { est, won }.
function playHardRound(rng, hs) {
  let s = rules.setup({ players: P, options: { rounds: 3 }, rng, now: 0 });
  const est = estimateTricks(s.hands[P[hs]]);
  while (s.phase === 'bid' || s.phase === 'play' || s.phase === 'trick') {
    if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const b = botMove(rules.view(s, id), id, id === P[hs] ? 'hard' : 'medium', rng, { mc: { samples: args.hardSamples, budgetMs: Infinity } });
    s = rules.apply(s, id, b.move, { rng, now: 0 });
  }
  return { est, won: s.won[P[hs]] };
}

if (!isMainThread) {
  const { weights, offset, hardOffset, seed, n } = workerData;
  Object.assign(args, workerData.args);
  setBidModel(weights, offset, hardOffset);
  const r = makeRng(seed);
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(playHardRound(r, i % 4));
  parentPort.postMessage(rows);
} else {
const rng = makeRng(args.seed);
for (let it = 0; it < args.iters; it++) {
  const rows = [];
  for (let r = 0; r < args.rounds; r++) rows.push(...playRound(rng));
  const w = ridge(rows);
  const est = rows.map(({ f }) => f.reduce((s, x, i) => s + x * w[i], 0));
  const mse = rows.reduce((s, { won }, i) => s + (est[i] - won) ** 2, 0) / rows.length;
  let best = { off: 0, score: -Infinity };
  for (let off = -1.5; off <= 0.51; off += 0.05) {
    let sc = 0;
    rows.forEach(({ won }, i) => { sc += pts(Math.min(8, Math.max(1, Math.round(est[i] + off))), won); });
    sc /= rows.length;
    if (sc > best.score) best = { off: Math.round(off * 100) / 100, score: sc };
  }
  setBidModel(w, best.off);
  console.log(`iter ${it + 1}: hands ${rows.length}, trick MSE ${mse.toFixed(3)}, offset ${best.off}, mean round score ${best.score.toFixed(3)}`);
}

for (let it = 0; it < args.hardIters; it++) {
  const m = getBidModel();
  const per = Math.ceil(args.hardRounds / args.threads);
  const parts = await Promise.all(Array.from({ length: args.threads }, (_, k) => new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ...m, seed: args.seed * 1000 + it * 100 + k, n: per, args } });
    w.once('message', resolve); w.once('error', reject);
  })));
  const rows = parts.flat();
  let best = { off: m.hardOffset, score: -Infinity };
  for (let off = -1; off <= 1.51; off += 0.05) {
    let sc = 0;
    for (const { est, won } of rows) sc += pts(Math.min(8, Math.max(1, Math.round(est + off))), won);
    sc /= rows.length;
    if (sc > best.score) best = { off: Math.round(off * 100) / 100, score: sc };
  }
  const now = rows.reduce((a, { est, won }) => a + pts(Math.min(8, Math.max(1, Math.round(est + m.hardOffset))), won), 0) / rows.length;
  const meanWon = rows.reduce((a, r) => a + r.won, 0) / rows.length;
  const meanEst = rows.reduce((a, r) => a + r.est, 0) / rows.length;
  setBidModel(m.weights, m.offset, best.off);
  console.log(`hard iter ${it + 1}: rounds ${rows.length}, mean tricks ${meanWon.toFixed(2)} vs estimate ${meanEst.toFixed(2)}, score at offset ${m.hardOffset}: ${now.toFixed(3)}, best offset ${best.off}: ${best.score.toFixed(3)}`);
}

const { weights, offset, hardOffset } = getBidModel();
const out = { version: 1, trainedBy: 'tools/train-callbreak.mjs', features: (await import('../games/callbreak/bot.js')).FEATURES, weights: weights.map(x => Math.round(x * 1e4) / 1e4), offset, hardOffset };
fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', args.out);
}
