// Offline self-play training for the Mini Golf bot.
//
//   node tools/train-minigolf.mjs [iterations] [rounds per hole]
//
// The bot chooses the putt whose resting place has the lowest "strokes still needed", read from a
// value table over the walking distance to the cup. This script learns that table by Monte Carlo
// value iteration: play every hole many times with the current table (medium level, so the shots
// carry realistic errors), record for every lie the strokes it really took from there, average
// them per distance bin, make the table non-decreasing, and repeat. Then it measures the final bot
// over 200 full games (hard vs easy, hard vs random) and writes games/minigolf/policy.json.
// Fully seeded; games run in worker threads.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME_DIR = path.join(HERE, '..', 'games', 'minigolf');
const OUT = path.join(GAME_DIR, 'policy.json');
const BIN = 0.1;
const BINS = 24;

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function loadMods() {
  const imp = (f) => import(pathToFileURL(path.join(GAME_DIR, f)).href);
  return { rules: await imp('index.js'), bot: await imp('bot.js'), phys: await imp('physics.js'), course: await imp('course.js') };
}

// Play one hole from the tee; returns [[distance, strokesTaken]...] for every lie.
function playHole(mods, idx, seed, table, level) {
  const { HOLES } = mods.course;
  const h = HOLES[idx];
  const rng = mulberry(seed);
  let x = h.tee[0], y = h.tee[1], strokes = 0, holed = false;
  const lies = [];
  while (strokes < 6 && !holed) {
    const d = mods.bot.pathDist(idx, x, y);
    lies.push([d, strokes]);
    const millAt = h.mill ? (ms) => (rng() * 360 + ms * 0) % 360 : null;
    const p = mods.bot.choosePutt(idx, x, y, strokes, level, rng, millAt, table);
    const r = mods.phys.simulate(h, x, y, p.angle, p.power, millAt ? millAt(p.delayMs) : 0);
    strokes += r.water ? 2 : 1;
    if (!r.water) { x = r.x; y = r.y; }
    holed = r.holed;
  }
  const total = holed ? strokes : 7;
  return lies.map(([d, s]) => [d, total - s]);
}

// A full game between two seats; cfg: { A: level | 'random', B: ... }. Returns the winner or null (tie).
function playGame(mods, seed, cfg) {
  const game = mods.rules.default;
  const rng = mulberry(seed);
  const ids = seed % 2 ? ['B', 'A'] : ['A', 'B'];
  let s = game.setup({ players: ids, options: { holes: 9 }, rng, now: 0 });
  let now = 0;
  for (let n = 0; n < 200 && s.phase !== 'over'; n++) {
    if (s.phase === 'between') { now += 4000; s = game.onDeadline(s, { rng, now }); continue; }
    const me = s.turn;
    let move;
    if (cfg[me] === 'random') move = { type: 'putt', angle: rng() * 360, power: 0.05 + rng() * 0.95 };
    else {
      const v = game.view(s, me);
      const b = v.balls[me];
      const h = mods.course.HOLES[v.hole];
      const at = (ms) => mods.rules.millAt(s, now + ms);
      const p = mods.bot.choosePutt(v.hole, b.x, b.y, b.strokes, cfg[me], rng, h.mill ? at : null);
      move = { type: 'putt', angle: p.angle, power: p.power };
      now += p.delayMs;
    }
    s = game.apply(s, me, move, { now });
    now += 2000;
  }
  const r = game.result(s);
  return r && r.winners.length === 1 ? r.winners[0] : null;
}

if (!isMainThread) {
  const mods = await loadMods();
  parentPort.on('message', (m) => {
    if (m.kind === 'hole') parentPort.postMessage({ id: m.id, out: playHole(mods, m.idx, m.seed, m.table, m.level) });
    else parentPort.postMessage({ id: m.id, out: playGame(mods, m.seed, m.cfg) });
  });
} else {
  const ITER = Number(process.argv[2]) || 3;
  const ROUNDS = Number(process.argv[3]) || 24;
  const threads = Math.max(1, Math.min(8, os.cpus().length - 1));
  const workers = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url)));
  const pending = new Map();
  let nextId = 0, rr = 0;
  for (const w of workers) w.on('message', (m) => { pending.get(m.id)(m.out); pending.delete(m.id); });
  const call = (msg) => new Promise((res) => { const id = nextId++; pending.set(id, res); workers[rr++ % threads].postMessage({ ...msg, id }); });
  const t0 = Date.now();
  let table = null;
  for (let it = 0; it < ITER; it++) {
    const jobs = [];
    for (let idx = 0; idx < 9; idx++) for (let k = 0; k < ROUNDS; k++) jobs.push(call({ kind: 'hole', idx, seed: 1000 * it + 37 * idx + k, table, level: 'medium' }));
    const all = (await Promise.all(jobs)).flat();
    const sum = new Array(BINS).fill(0), cnt = new Array(BINS).fill(0);
    for (const [d, s] of all) { const b = Math.min(BINS - 1, Math.round(d / BIN)); sum[b] += s; cnt[b] += 1; }
    const next = [];
    for (let b = 0; b < BINS; b++) {
      const prior = 1 + b * BIN * 2.2;
      next.push(cnt[b] ? (sum[b] + prior * 2) / (cnt[b] + 2) : prior); // light prior for empty bins
    }
    next[0] = Math.min(next[0], 1);
    for (let b = 1; b < BINS; b++) next[b] = Math.max(next[b], next[b - 1]); // further never easier
    table = next.map((v) => Math.round(v * 1000) / 1000);
    console.log(`iteration ${it + 1}/${ITER}: ${all.length} lies, table ${JSON.stringify(table.slice(0, 12))}... (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ version: 1, method: 'monte-carlo value iteration (self-play)', bin: BIN, value: table }, null, 1) + '\n');
  // Evaluation over full games with the new table (workers reload the module from disk).
  for (const w of workers) w.terminate();
  const ws2 = Array.from({ length: threads }, () => new Worker(fileURLToPath(import.meta.url)));
  for (const w of ws2) w.on('message', (m) => { pending.get(m.id)(m.out); pending.delete(m.id); });
  const call2 = (msg) => new Promise((res) => { const id = nextId++; pending.set(id, res); ws2[rr++ % threads].postMessage({ ...msg, id }); });
  const N = 200;
  const count = async (cfg, base) => {
    const res = await Promise.all(Array.from({ length: N }, (_, k) => call2({ kind: 'game', seed: base + k, cfg })));
    return { wins: res.filter((x) => x === 'A').length, ties: res.filter((x) => x === null).length, games: N };
  };
  const hardVsEasy = await count({ A: 'hard', B: 'easy' }, 50000);
  const hardVsRandom = await count({ A: 'hard', B: 'random' }, 60000);
  const policy = { version: 1, method: 'monte-carlo value iteration (self-play)', iterations: ITER, roundsPerHole: ROUNDS, bin: BIN, value: table, eval: { hardVsEasy, hardVsRandom } };
  fs.writeFileSync(OUT, JSON.stringify(policy, null, 1) + '\n');
  console.log(JSON.stringify(policy.eval), `${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const w of ws2) w.terminate();
}
