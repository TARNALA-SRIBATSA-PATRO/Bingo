// Offline self-play training for the shogi bot's evaluation weights.
//
//   node tools/train-shogi.mjs [generations=2] [gamesPerGeneration=500]
//   node tools/train-shogi.mjs --eval [games=200]      hard vs easy and hard vs random
//
// Texel-style reinforcement from self-play: every generation, the current weights play games
// against themselves (short node-limited searches, randomised openings, worker threads). Every
// quiet position from those games is labelled with the final result, and the weights are fitted
// by gradient descent (Adam) so that sigmoid(eval / 400) predicts a blend of the final result and
// the deeper search score of that position. The next generation
// plays with the improved weights. Generation 0 starts from the untuned baseline (classic piece
// values, crossed soldiers doubled, every other weight zero). Writes games/shogi/policy.json.
//
// --eval plays full games through the real rules module and the real botMove (the same calls the
// server makes), colours alternating, and prints win / draw / loss for the hard bot.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { START_SFEN, fromSFEN, legalMoves, makeMove, inCheck, repetitionKey } from '../games/shogi/core.js';
import { evaluate, baselineWeights, N_WEIGHTS, PST } from '../games/shogi/eval.js';
import { chooseMove, botMove } from '../games/shogi/bot.js';
import game from '../games/shogi/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'shogi', 'policy.json');

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Self-play game with weights W. Returns { result (Sente POV 1 / 0.5 / 0), samples: [{ x: [idx, val...], s }] }
// where s is the search score of that position (Sente POV, centipawns) or null.
function selfPlay(W, rng, { nodes = 3000, randomPlies = 6, maxPlies = 300 } = {}) {
  const pos = fromSFEN(START_SFEN);
  const reps = new Map();
  const samples = [];
  let result = 0.5;
  for (let ply = 0; ply < maxPlies; ply++) {
    const legal = legalMoves(pos);
    if (!legal.length) { result = pos.side === 0 ? 0 : 1; break; }
    const key = repetitionKey(pos);
    const n = (reps.get(key) || 0) + 1;
    reps.set(key, n);
    if (n >= 4) break;
    let m, score = null;
    if (ply < randomPlies || n >= 2 || rng() < 0.05) m = legal[Math.floor(rng() * legal.length)];
    else {
      const r = chooseMove(pos, 'hard', rng, { W, maxNodes: nodes, timeMs: Infinity });
      m = r.move || legal[0];
      if (Math.abs(r.score) < 5000) score = pos.side ? -r.score : r.score;
    }
    if (ply >= randomPlies && !inCheck(pos) && ply % 2 === 0) {
      const f = new Float64Array(N_WEIGHTS);
      evaluate(pos, W, f);
      const sparse = [];
      for (let i = 0; i < N_WEIGHTS; i++) if (f[i]) sparse.push(i, f[i]);
      samples.push({ x: sparse, s: score });
    }
    makeMove(pos, m);
    pos.stack.length = 0;
  }
  return { result, samples };
}

// One full game through the rules module. `kinds` = { [playerId]: 'hard' | 'easy' | 'random' }.
function ruleGame(kinds, ids, rng) {
  let s = game.setup({ players: ids, options: { time: '10+30b' }, rng, now: 0 });
  let now = 0;
  let maxMs = 0;
  for (let ply = 0; ply < 400 && s.phase === 'play'; ply++) {
    const id = game.actors(s)[0];
    const view = game.view(s, id);
    let move;
    if (kinds[id] === 'random') {
      const froms = Object.keys(view.legal);
      const f = froms[Math.floor(rng() * froms.length)];
      const to = view.legal[f][Math.floor(rng() * view.legal[f].length)];
      move = f.endsWith('*') ? { type: 'drop', piece: f[0], to } : { type: 'move', from: f, to };
      if (view.promo[f + to]) move.promote = view.promo[f + to] === 'must' || rng() < 0.5;
    } else {
      const t = performance.now();
      move = botMove(view, id, kinds[id], rng).move;
      maxMs = Math.max(maxMs, performance.now() - t);
    }
    now += 1;
    s = game.apply(s, id, move, { now });
  }
  const res = game.result(s);
  return { winner: res ? res.winners[0] || null : null, reason: s.reason || 'move-cap', maxMs };
}

if (!isMainThread) {
  const { task, W, seed, count } = workerData;
  const rng = mulberry32(seed);
  if (task === 'selfplay') {
    const out = [];
    for (let g = 0; g < count; g++) out.push(selfPlay(W, rng));
    parentPort.postMessage(out);
  } else {
    const out = [];
    for (let g = 0; g < count; g++) {
      const hardFirst = (seed + g) % 2 === 0;
      const ids = hardFirst ? ['hard', 'opp'] : ['opp', 'hard'];
      // setup draws rng once for colours; feed a fixed value so colours alternate exactly.
      let first = true;
      const r = () => (first ? ((first = false), 0.1) : rng());
      const kinds = { hard: 'hard', opp: task };
      out.push(ruleGame(kinds, ids, r));
    }
    parentPort.postMessage(out);
  }
} else {
  main();
}

function runWorkers(task, W, total, workers, seed0) {
  const per = Math.ceil(total / workers);
  const jobs = [];
  for (let i = 0; i < workers; i++) {
    const count = Math.min(per, total - per * i);
    if (count <= 0) break;
    jobs.push(new Promise((resolve, reject) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { task, W, seed: seed0 + i * 7919, count } });
      w.once('message', resolve);
      w.once('error', reject);
    }));
  }
  return Promise.all(jobs).then((r) => r.flat());
}

function fit(W0, data, { epochs = 25, lr = 0.5 } = {}) {
  const W = Float64Array.from(W0);
  const m = new Float64Array(N_WEIGHTS), v = new Float64Array(N_WEIGHTS);
  const b1 = 0.9, b2 = 0.999, eps = 1e-8;
  let t = 0;
  const loss = () => {
    let L = 0;
    for (const { x, y } of data) {
      let e = 0;
      for (let i = 0; i < x.length; i += 2) e += W[x[i]] * x[i + 1];
      const p = 1 / (1 + Math.exp(-e / 400));
      L += (p - y) * (p - y);
    }
    return L / data.length;
  };
  const before = loss();
  const batch = 2048;
  for (let ep = 0; ep < epochs; ep++) {
    for (let s0 = 0; s0 < data.length; s0 += batch) {
      const g = new Float64Array(N_WEIGHTS);
      const end = Math.min(data.length, s0 + batch);
      for (let k = s0; k < end; k++) {
        const { x, y } = data[k];
        let e = 0;
        for (let i = 0; i < x.length; i += 2) e += W[x[i]] * x[i + 1];
        const p = 1 / (1 + Math.exp(-e / 400));
        const d = 2 * (p - y) * p * (1 - p) / 400;
        for (let i = 0; i < x.length; i += 2) g[x[i]] += d * x[i + 1];
      }
      t++;
      for (let i = 0; i < N_WEIGHTS; i++) {
        // Piece values (board and hand) stay at the classic values: at this search budget the
        // self-play results are too noisy to move them sensibly. Positional weights are learned.
        if (i < PST) continue;
        const gi = g[i] / (end - s0);
        m[i] = b1 * m[i] + (1 - b1) * gi;
        v[i] = b2 * v[i] + (1 - b2) * gi * gi;
        W[i] -= lr * (m[i] / (1 - b1 ** t)) / (Math.sqrt(v[i] / (1 - b2 ** t)) + eps);
        W[i] = Math.max(-120, Math.min(120, W[i] * 0.999));
      }
    }
  }
  return { W: Array.from(W, (x) => Math.round(x)), before, after: loss() };
}

async function main() {
  const args = process.argv.slice(2);
  const workers = Math.max(1, Math.min(11, os.cpus().length - 1));
  if (args[0] === '--eval') {
    const n = Number(args[1]) || 200;
    for (const opp of ['easy', 'random']) {
      const t0 = Date.now();
      const res = await runWorkers(opp, null, n, workers, 12345);
      const w = res.filter((r) => r.winner === 'hard').length;
      const l = res.filter((r) => r.winner === 'opp').length;
      const reasons = {};
      for (const r of res) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
      const maxMs = Math.max(...res.map((r) => r.maxMs));
      console.log(`hard vs ${opp}: ${n} games, win ${w}, draw ${n - w - l}, loss ${l} (${(100 * w / n).toFixed(1)}% wins); max compute ${maxMs.toFixed(0)} ms; reasons ${JSON.stringify(reasons)}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    return;
  }
  const gens = Number(args[0]) || 2;
  const games = Number(args[1]) || 500;
  let W = baselineWeights();
  const t0 = Date.now();
  for (let g = 0; g < gens; g++) {
    const res = await runWorkers('selfplay', W, games, workers, 1000 + g * 101);
    const data = [];
    let sente = 0, draws = 0;
    for (const r of res) {
      if (r.result === 1) sente++; else if (r.result === 0.5) draws++;
      // Label: half the game result, half the searched score (less noisy than the result alone).
      for (const { x, s } of r.samples) data.push({ x, y: s === null ? r.result : 0.5 * r.result + 0.5 / (1 + Math.exp(-s / 400)) });
    }
    const f = fit(W, data);
    console.log(`gen ${g + 1}: ${res.length} games (sente ${sente}, draws ${draws}), ${data.length} positions, loss ${f.before.toFixed(4)} -> ${f.after.toFixed(4)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    W = f.W;
  }
  const policy = { version: 1, trainedAt: new Date().toISOString().slice(0, 10), method: 'texel self-play', generations: gens, gamesPerGeneration: games, weights: W };
  fs.writeFileSync(OUT, JSON.stringify(policy));
  console.log(`wrote ${OUT} (${fs.statSync(OUT).size} bytes)`);
}
