// Offline self-play training for the Pool bot.
//
//   node tools/train-pool.mjs [generations] [population] [games per sample]
//
// The bot scores each simulated shot with a linear value function (balls of its group pocketed,
// the opponent's pocketed, turn kept, foul, how easy its next pot is, how easy the opponent's next
// pot is). This script tunes those weights with the cross-entropy method: each generation samples
// weight vectors around the current mean, plays each one against the current mean in seeded games
// (both seats, same seeds), keeps the best quarter and refits. Games run in worker threads. Fully
// seeded, so a rerun gives the same policy.json. Then it measures the final bot over 200 games
// (hard vs easy, hard vs random) and writes games/pool/policy.json.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'games', 'pool');
const OUT = path.join(GAME_DIR, 'policy.json');
const FEATURES = ['own', 'opp', 'keep', 'foul', 'next', 'oppNext'];

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function loadMods() {
  const rules = await import(pathToFileURL(path.join(GAME_DIR, 'index.js')).href);
  const bot = await import(pathToFileURL(path.join(GAME_DIR, 'bot.js')).href);
  const phys = await import(pathToFileURL(path.join(GAME_DIR, 'physics.js')).href);
  return { rules, bot, phys };
}

// cfg per seat: { level, weights } or { random: true }. Returns the winner id ('A' / 'B') or null.
function playGame(seed, cfg, mods) {
  const game = mods.rules.default;
  const rng = mulberry(seed);
  const ids = seed % 2 ? ['B', 'A'] : ['A', 'B'];
  let s = game.setup({ players: ids, options: {}, rng, now: 0 });
  for (let n = 0; n < 260 && s.phase !== 'over'; n++) {
    if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
    const me = s.turn;
    const c = cfg[me];
    let move;
    if (c.random) {
      const { R, W, H, placementOk } = mods.phys;
      move = { type: 'shoot', angle: rng() * 360, power: 0.1 + rng() * 0.9, spin: 0 };
      if (s.ballInHand) for (let k = 0; k < 200; k++) { const p = [R + rng() * (s.kitchen ? 0.45 : W - 2 * R), R + rng() * (H - 2 * R)]; if (placementOk(s.balls, p[0], p[1], s.kitchen)) { move.cue = p; break; } }
      if (mods.rules.onEight(s, me)) move.call = Math.floor(rng() * 6);
    } else {
      move = mods.bot.chooseShot(mods.bot.stateFromView(game.view(s, me)), me, c.level, rng, c.weights).move;
    }
    s = game.apply(s, me, move, { now: 0 });
  }
  return s.winner;
}

if (!isMainThread) {
  const mods = await loadMods();
  parentPort.on('message', ({ id, seed, cfg }) => {
    parentPort.postMessage({ id, winner: playGame(seed, cfg, mods) });
  });
} else {
  const GENS = Number(process.argv[2]) || 5;
  const POP = Number(process.argv[3]) || 12;
  const GAMES = Number(process.argv[4]) || 20;
  const threads = Math.max(1, Math.min(8, os.cpus().length - 1));
  const workers = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url), { workerData: {} }));
  let nextId = 0;
  const pending = new Map();
  for (const w of workers) w.on('message', (m) => { pending.get(m.id)(m.winner); pending.delete(m.id); });
  let rr = 0;
  const run = (seed, cfg) => new Promise((res) => { const id = nextId++; pending.set(id, res); workers[rr++ % threads].postMessage({ id, seed, cfg }); });

  const mods = await loadMods();
  const rng = mulberry(20261225);
  const gauss = () => { const u = Math.max(1e-9, rng()), v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  let mean = { ...mods.bot.DEFAULT_WEIGHTS };
  let sd = Object.fromEntries(FEATURES.map((k) => [k, 0.5]));
  const t0 = Date.now();
  for (let g = 0; g < GENS; g++) {
    const pop = Array.from({ length: POP }, () => Object.fromEntries(FEATURES.map((k) => [k, Math.round((mean[k] + sd[k] * gauss()) * 1000) / 1000])));
    const scores = await Promise.all(pop.map(async (w, i) => {
      const res = await Promise.all(Array.from({ length: GAMES }, (_, k) => run(1000 * g + 31 * i + k, { A: { level: 'medium', weights: w }, B: { level: 'medium', weights: mean } })));
      return res.filter((x) => x === 'A').length;
    }));
    const order = pop.map((w, i) => ({ w, s: scores[i] })).sort((a, b) => b.s - a.s);
    const elite = order.slice(0, Math.max(2, Math.round(POP / 4)));
    for (const k of FEATURES) {
      const vals = elite.map((e) => e.w[k]);
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      const v = vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length;
      mean[k] = Math.round(m * 1000) / 1000;
      sd[k] = Math.max(0.08, Math.sqrt(v));
    }
    console.log(`gen ${g + 1}/${GENS}: best ${order[0].s}/${GAMES}, mean ${JSON.stringify(mean)} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }

  const evalN = 200;
  const count = async (cfg, base) => (await Promise.all(Array.from({ length: evalN }, (_, k) => run(base + k, cfg)))).filter((x) => x === 'A').length;
  let learnedVsDefault = await count({ A: { level: 'hard', weights: mean }, B: { level: 'hard', weights: mods.bot.DEFAULT_WEIGHTS } }, 50000);
  // Keep the hand-set weights if the learned ones do not beat them.
  let kept = 'learned';
  if (learnedVsDefault < evalN / 2) { console.log(`learned weights won only ${learnedVsDefault}/${evalN}; keeping the defaults`); mean = { ...mods.bot.DEFAULT_WEIGHTS }; kept = 'default'; }
  const hardVsEasy = await count({ A: { level: 'hard', weights: mean }, B: { level: 'easy', weights: mean } }, 60000);
  const hardVsRandom = await count({ A: { level: 'hard', weights: mean }, B: { random: true } }, 70000);
  const policy = {
    version: 1,
    method: 'cross-entropy self-play',
    kept,
    generations: GENS,
    population: POP,
    weights: mean,
    eval: {
      learnedVsDefault_hard: { wins: learnedVsDefault, games: evalN, rate: learnedVsDefault / evalN },
      hardVsEasy: { wins: hardVsEasy, games: evalN, rate: hardVsEasy / evalN },
      hardVsRandom: { wins: hardVsRandom, games: evalN, rate: hardVsRandom / evalN },
    },
  };
  fs.writeFileSync(OUT, JSON.stringify(policy, null, 1) + '\n');
  console.log(JSON.stringify(policy.eval), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const w of workers) w.terminate();
}
