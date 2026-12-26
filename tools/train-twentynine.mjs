#!/usr/bin/env node
/**
 * train-twentynine.mjs
 * Fits the 29 bot's bid model by self-play and writes games/twentynine/policy.json.
 *
 * 1. Bid estimate: plays seeded hands where the first player to speak takes the bid, chooses trump
 *    from its first four cards the way the bot does, and all four seats play with the medium
 *    heuristic. It records the features of those four cards and the card points the bidding team
 *    took, and fits a linear estimate by ridge least squares. A few iterations let the estimate
 *    and the play settle together (the hands are the same; the bids do not change the play).
 * 2. Bid offset: the bot bids up to floor(estimate + offset). Each candidate offset plays whole
 *    games (medium play, a team with the candidate against a team with the current offset), in
 *    worker threads; the offset with the best win rate is kept.
 * 3. Report: 200 games each of hard team vs easy team and hard team vs a random team (hard search
 *    with a fixed sample count, so it is reproducible), stored in policy.json under "eval".
 *
 * Usage: node tools/train-twentynine.mjs [--hands 12000] [--iters 2] [--games 300] [--evalGames 200]
 *        [--samples 30] [--seed 29] [--threads 8] [--out path]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import rules, { legalPlays } from '../games/twentynine/index.js';
import { botMove, features, setBidModel, getBidModel, chooseTrumpCard, F, FEATURES } from '../games/twentynine/bot.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = { hands: 12000, iters: 2, games: 300, evalGames: 200, samples: 30, seed: 29, threads: Math.max(1, Math.min(8, os.cpus().length)), out: path.join(here, '..', 'games', 'twentynine', 'policy.json') };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (k in args) args[k] = k === 'out' ? process.argv[i + 1] : Number(process.argv[i + 1]);
}
function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const P = ['a', 'b', 'c', 'd'];
const OPTS = { hands: 20, turnSeconds: 30, doubling: true, pair: true };

// One hand: the first speaker bids 16 and the rest pass; medium play. Returns { f, pts }.
function playHand(rng) {
  let s = rules.setup({ players: P, options: { ...OPTS, doubling: false }, rng, now: 0 });
  const first = rules.actors(s)[0];
  const f = features(s.hands[first]);
  s = rules.apply(s, first, { type: 'bid', n: 16 }, { rng, now: 0 });
  while (s.phase === 'bid') { const id = rules.actors(s)[0]; s = rules.apply(s, id, { type: 'pass' }, { rng, now: 0 }); }
  s = rules.apply(s, first, { type: 'trump', card: chooseTrumpCard(s.hands[first]) }, { rng, now: 0 });
  while (s.phase === 'play' || s.phase === 'trick') {
    if (s.phase === 'trick') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const b = botMove(rules.view(s, id), id, 'medium', rng);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
  }
  const h = s.history[s.history.length - 1];
  return { f, pts: h.points[P.indexOf(first) % 2] };
}

function ridge(rows, lambda = 2) {
  const A = Array.from({ length: F }, () => new Array(F).fill(0));
  const b = new Array(F).fill(0);
  for (const { f, pts } of rows) for (let i = 0; i < F; i++) { b[i] += f[i] * pts; for (let j = 0; j < F; j++) A[i][j] += f[i] * f[j]; }
  for (let i = 1; i < F; i++) A[i][i] += lambda;
  for (let c = 0; c < F; c++) {
    let p = c; for (let r = c + 1; r < F; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = 0; r < F; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < F; j++) A[r][j] -= k * A[c][j]; b[r] -= k * b[c]; }
  }
  return b.map((v, i) => v / A[i][i]);
}

// A random but legal player.
function randomMove(view, id, rng) {
  const pick = arr => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  if (view.phase === 'bid') {
    const lo = view.high ? view.high.n + 1 : 16;
    if (lo > 28 || rng() < 0.6) {
      const others = view.players.filter(x => x !== id);
      if (!view.high && others.every(x => view.bids[x] === 'pass')) return { type: 'bid', n: 16 };
      return { type: 'pass' };
    }
    return { type: 'bid', n: lo + Math.floor(rng() * Math.min(3, 29 - lo)) };
  }
  if (view.phase === 'trump') return { type: 'trump', card: pick(view.hand) };
  if (view.phase === 'double') return { type: view.dstage, yes: rng() < 0.2 };
  if (view.canPair && rng() < 0.5) return { type: 'pair' };
  if (view.canReveal && rng() < 0.3) return { type: 'reveal' };
  return { type: 'play', card: pick(view.legal) };
}

// One game; kinds[team] in 'easy' | 'medium' | 'hard' | 'random'; offsets[team] overrides the bid offset.
// Returns the winning team (0, 1) or -1 for a draw.
function playGame(rng, kinds, { offsets = [undefined, undefined], mc } = {}) {
  let s = rules.setup({ players: P, options: OPTS, rng, now: 0 });
  for (let guard = 0; guard < 20000 && s.phase !== 'over'; guard++) {
    if (s.phase === 'trick' || s.phase === 'handEnd') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const t = P.indexOf(id) % 2;
    const v = rules.view(s, id);
    const move = kinds[t] === 'random' ? randomMove(v, id, rng) : botMove(v, id, kinds[t], rng, { mc, bidOffset: offsets[t] }).move;
    if (rules.validate(s, id, move)) throw new Error(`illegal ${JSON.stringify(move)}: ${rules.validate(s, id, move)}`);
    s = rules.apply(s, id, move, { rng, now: 0 });
  }
  const r = rules.result(s);
  return r.draw ? -1 : P.indexOf(r.winners[0]) % 2;
}

if (!isMainThread) {
  const { model, seed, n, kinds, offsets, mc } = workerData;
  setBidModel(model.weights, model.offset);
  const rng = makeRng(seed);
  const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    // Swap the teams' seats every other game.
    const swap = i % 2 === 1;
    const k = swap ? [kinds[1], kinds[0]] : kinds;
    const o = swap ? [offsets[1], offsets[0]] : offsets;
    const w = playGame(rng, k, { offsets: o, mc });
    if (w < 0) out[2]++; else out[swap ? 1 - w : w]++;
  }
  parentPort.postMessage(out);
} else {
  const t0 = Date.now();
  const runGames = async (total, kinds, offsets, seedBase, mc) => {
    const per = Math.ceil(total / args.threads);
    const parts = await Promise.all(Array.from({ length: args.threads }, (_, k) => new Promise((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { model: getBidModel(), seed: seedBase + k, n: per, kinds, offsets, mc } });
      w.once('message', resolve); w.once('error', reject);
    })));
    return parts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
  };

  const rng = makeRng(args.seed);
  let rows = [];
  for (let it = 0; it < args.iters; it++) {
    rows = [];
    const r = makeRng(args.seed + it);
    for (let h = 0; h < args.hands; h++) rows.push(playHand(r));
    const w = ridge(rows);
    const est = rows.map(({ f }) => f.reduce((s, x, i) => s + x * w[i], 0));
    const mse = rows.reduce((s, { pts }, i) => s + (est[i] - pts) ** 2, 0) / rows.length;
    // Starting offset: best mean result if the bot always played its maximum bid.
    let best = { off: 0, score: -Infinity };
    for (let off = -6; off <= 3.01; off += 0.5) {
      let sc = 0;
      rows.forEach(({ pts }, i) => { const b = Math.min(28, Math.floor(est[i] + off)); if (b >= 16) sc += pts >= b ? 1 : -1; });
      sc /= rows.length;
      if (sc > best.score) best = { off, score: sc };
    }
    setBidModel(w, best.off);
    console.log(`iter ${it + 1}: hands ${rows.length}, points RMSE ${Math.sqrt(mse).toFixed(2)}, mean points ${(rows.reduce((a, r) => a + r.pts, 0) / rows.length).toFixed(2)}, offset ${best.off} (${best.score.toFixed(3)})`);
  }
  void rng;

  // Offset by whole games: each candidate against the current offset.
  const cur = getBidModel().offset;
  let bestOff = { off: cur, rate: 0.5 };
  for (const d of [-3, -2, -1, 1, 2]) {
    const off = cur + d;
    const [a, b, dr] = await runGames(args.games, ['medium', 'medium'], [off, cur], 5000 + d * 100);
    const rate = (a + dr / 2) / (a + b + dr);
    console.log(`offset ${off} vs ${cur}: won ${a}, lost ${b}, drawn ${dr} (${(rate * 100).toFixed(1)} percent)`);
    if (rate > bestOff.rate + 0.03) bestOff = { off, rate };
  }
  setBidModel(getBidModel().weights, bestOff.off);
  console.log(`chosen offset ${bestOff.off}`);

  const mc = { samples: args.samples, budgetMs: Infinity, minSamples: args.samples };
  const pct = ([a, b, dr]) => `${a} won, ${b} lost, ${dr} drawn (${((a / (a + b + dr)) * 100).toFixed(1)} percent)`;
  const hardEasy = await runGames(args.evalGames, ['hard', 'easy'], [undefined, undefined], 90000, mc);
  console.log(`hard team vs easy team, ${args.evalGames} games: ${pct(hardEasy)}`);
  const hardRandom = await runGames(args.evalGames, ['hard', 'random'], [undefined, undefined], 91000, mc);
  console.log(`hard team vs random team, ${args.evalGames} games: ${pct(hardRandom)}`);
  const medEasy = await runGames(args.evalGames, ['medium', 'easy'], [undefined, undefined], 92000);
  console.log(`medium team vs easy team, ${args.evalGames} games: ${pct(medEasy)}`);
  const hardMed = await runGames(args.evalGames, ['hard', 'medium'], [undefined, undefined], 93000, mc);
  console.log(`hard team vs medium team, ${args.evalGames} games: ${pct(hardMed)}`);

  const { weights, offset } = getBidModel();
  const out = {
    version: 1,
    trainedBy: 'tools/train-twentynine.mjs',
    features: FEATURES,
    weights: weights.map(x => Math.round(x * 1e4) / 1e4),
    offset,
    eval: { games: args.evalGames, samples: args.samples, hardVsEasy: hardEasy, hardVsRandom: hardRandom, mediumVsEasy: medEasy, hardVsMedium: hardMed },
  };
  fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
  console.log('wrote', args.out, `in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  void legalPlays;
}
