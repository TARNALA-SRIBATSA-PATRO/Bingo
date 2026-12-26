// Offline self-play training for the Carrom bot.
//
//   node tools/train-carrom.mjs [generations] [population]
//
// The bot scores each simulated shot outcome with a linear value function over a few features
// (own / opponent pieces pocketed, foul, queen covered or pending, turn kept, how close the pieces
// left on the board sit to the pockets). This script tunes those weights with the cross-entropy
// method: each generation samples weight vectors around the current mean, plays every sample
// against the current mean in seeded games (both seats, same seeds), keeps the best quarter and
// refits the mean and spread to them. Games run in parallel worker threads. Fully seeded, so a
// rerun gives the same policy.json. Writes games/carrom/policy.json and prints an evaluation.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'games', 'carrom');
const OUT = path.join(GAME_DIR, 'policy.json');

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Play one game. levels/weights per seat id. Returns { winner, diff (A minus B pocketed), shots }.
async function playGame(seed, A, B, mods) {
  const { default: game } = mods.rules;
  const { chooseShot, stateFromView } = mods.bot;
  const rng = mulberry(seed);
  const flip = seed % 2 === 1;
  const ids = flip ? ['B', 'A'] : ['A', 'B'];
  const cfg = { A, B };
  let s = game.setup({ players: ids, options: {}, now: 0 });
  let n = 0;
  while (s.phase !== 'over' && n < 160) {
    if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
    const me = s.turn;
    const st = stateFromView(game.view(s, me));
    const { move } = chooseShot(st, me, cfg[me].level, rng, cfg[me].weights);
    s = game.apply(s, me, move, { now: 0 });
    n++;
  }
  const v = game.view(s, null);
  return { winner: s.winner, diff: v.pocketed.A - v.pocketed.B, shots: n };
}

async function loadMods() {
  const rules = await import(pathToFileURL(path.join(GAME_DIR, 'index.js')).href);
  const bot = await import(pathToFileURL(path.join(GAME_DIR, 'bot.js')).href);
  return { rules, bot };
}

if (!isMainThread) {
  const mods = await loadMods();
  parentPort.on('message', async (job) => {
    const out = [];
    for (const g of job.games) out.push({ key: g.key, ...(await playGame(g.seed, g.A, g.B, mods)) });
    parentPort.postMessage(out);
  });
} else {
  const GENS = Number(process.argv[2]) || 8;
  const POP = Number(process.argv[3]) || 16;
  const GAMES = 8; // per sample (4 seeds x both seats)
  const TRAIN_LEVEL = process.env.TRAIN_LEVEL || 'hard'; // level both sides search at while training
  const mods = await loadMods();
  const { FEATURES, DEFAULT_WEIGHTS } = mods.bot;

  const nW = Math.max(1, Math.min(os.cpus().length - 1, 11));
  const workers = Array.from({ length: nW }, () => new Worker(fileURLToPath(import.meta.url)));
  const runAll = async (games) => {
    const chunks = workers.map(() => []);
    games.forEach((g, i) => chunks[i % nW].push(g));
    const parts = await Promise.all(workers.map((w, i) => new Promise((res) => {
      w.once('message', res);
      w.postMessage({ games: chunks[i] });
    })));
    return parts.flat();
  };

  const rng = mulberry(20261218);
  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  let mean = FEATURES.map((k) => DEFAULT_WEIGHTS[k]);
  let sd = FEATURES.map(() => 0.5);
  const toW = (vec) => Object.fromEntries(FEATURES.map((k, i) => [k, Math.round(vec[i] * 1000) / 1000]));
  const t0 = Date.now();
  for (let g = 0; g < GENS; g++) {
    const samples = Array.from({ length: POP }, () => mean.map((m, i) => m + sd[i] * gauss()));
    const games = [];
    samples.forEach((smp, si) => {
      for (let k = 0; k < GAMES; k++) {
        games.push({ key: si, seed: 1000 * (g + 1) + k, A: { level: TRAIN_LEVEL, weights: toW(smp) }, B: { level: TRAIN_LEVEL, weights: toW(mean) } });
      }
    });
    const res = await runAll(games);
    const fit = samples.map(() => 0);
    for (const r of res) fit[r.key] += (r.winner === 'A' ? 1 : 0) + 0.03 * r.diff;
    const order = fit.map((f, i) => [f, i]).sort((a, b) => b[0] - a[0]);
    const elite = order.slice(0, Math.max(2, Math.round(POP / 4))).map(([, i]) => samples[i]);
    mean = FEATURES.map((_, j) => elite.reduce((s, e) => s + e[j], 0) / elite.length);
    sd = FEATURES.map((_, j) => Math.max(0.05, Math.sqrt(elite.reduce((s, e) => s + (e[j] - mean[j]) ** 2, 0) / elite.length)));
    console.log(`gen ${g + 1}/${GENS}  best ${(order[0][0] / GAMES).toFixed(2)}  mean fitness ${(fit.reduce((a, b) => a + b, 0) / POP / GAMES).toFixed(2)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const learned = toW(mean);

  // Evaluation on fresh seeds.
  const evalPair = async (A, B, n, base) => {
    const games = Array.from({ length: n }, (_, k) => ({ key: 0, seed: base + k, A, B }));
    const res = await runAll(games);
    const wins = res.filter((r) => r.winner === 'A').length;
    return { wins, games: n, rate: Math.round((wins / n) * 1000) / 1000 };
  };
  const evals = {
    learnedVsDefault_hard: await evalPair({ level: 'hard', weights: learned }, { level: 'hard', weights: DEFAULT_WEIGHTS }, 60, 900000),
    hardVsMedium: await evalPair({ level: 'hard', weights: learned }, { level: 'medium', weights: learned }, 60, 910000),
    mediumVsEasy: await evalPair({ level: 'medium', weights: learned }, { level: 'easy', weights: learned }, 60, 920000),
  };
  console.log(evals);
  fs.writeFileSync(OUT, JSON.stringify({ version: 1, method: 'cross-entropy self-play', generations: GENS, population: POP, weights: learned, eval: evals }, null, 1) + '\n');
  console.log('wrote', OUT, learned);
  for (const w of workers) w.terminate();
}
