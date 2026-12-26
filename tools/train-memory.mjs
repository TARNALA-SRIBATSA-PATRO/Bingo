// Tunes the Memory Match bot's memory model so easy / medium / hard land on target win rates
// against a simulated reference human, then writes games/memory/policy.json.
//
//   node tools/train-memory.mjs [--matches 1500] [--seed 11]
//
// The bot is not a learned policy (memory games have no real decisions); this is calibration.
// A skill scalar s in [0,1] maps to (capacity, retention, slip); we bisect s per difficulty so the
// win rate (draw = half) against the reference human hits the target (30 / 50 / 70 percent).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/memory/index.js';
import { decide, newMemory } from '../games/memory/bot.js';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? Number(args[i + 1]) : d; };
const MATCHES = arg('matches', 1500);
const SEED = arg('seed', 11);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reference human: remembers about 7 recent cards, forgets a little, slips now and then.
export const HUMAN = { capacity: 6, retention: 0.9, slip: 0.06 };
// Capacity is fixed per level (about 4 / 10 / near-perfect); skill tunes retention and slip.
const CAPACITY = { easy: 4, medium: 10, hard: 40 };
export const fromSkill = (s, capacity) => ({
  capacity,
  retention: Math.round((0.6 + 0.39 * s) * 1000) / 1000,
  slip: Math.round((0.25 - 0.23 * s) * 1000) / 1000,
});

// Plays one match; returns 1 if player A wins, 0.5 draw, 0.
export function playMatch(paramsA, paramsB, rng, grid = 20, aFirst = true) {
  const ids = aFirst ? ['A', 'B'] : ['B', 'A'];
  const P = { A: paramsA, B: paramsB };
  const mem = { A: newMemory(), B: newMemory() };
  let now = 0;
  let st = game.setup({ players: ids, options: { grid }, rng, now });
  let guard = 0;
  while (st.phase !== 'over' && guard++ < 5000) {
    if (st.phase === 'reveal') { now = st.deadline; st = game.onDeadline(st, { rng, now }); continue; }
    const view = game.view(st);
    // both seats observe every state, like humans watching the table
    const who = st.turn;
    for (const id of ids) observeOnly(mem[id], view);
    const idx = decide(view, mem[who], P[who], rng);
    st = game.apply(st, who, { type: 'flip', index: idx }, { now, rng });
  }
  const r = game.result(st);
  if (r.draw) return 0.5;
  return r.winners[0] === 'A' ? 1 : 0;
}

import { observe as observeOnly } from '../games/memory/bot.js';

function rate(paramsA, matches, seed, grid = 20) {
  const rng = mulberry32(seed);
  let sum = 0;
  for (let i = 0; i < matches; i++) sum += playMatch(paramsA, HUMAN, rng, grid, i % 2 === 0);
  return sum / matches;
}

function tune(target, capacity) {
  let lo = 0, hi = 1, best = { s: 0.5, err: 9 };
  for (let k = 0; k < 9; k++) {
    const s = (lo + hi) / 2;
    const r = rate(fromSkill(s, capacity), MATCHES, SEED + k);
    const err = Math.abs(r - target);
    if (err < best.err) best = { s, err, r };
    if (r < target) lo = s; else hi = s;
  }
  return best;
}

if (process.argv[1] && process.argv[1].endsWith('train-memory.mjs')) {
  const targets = { easy: 0.3, medium: 0.5, hard: 0.7 };
  const out = { params: {}, achieved: {} };
  for (const [d, t] of Object.entries(targets)) {
    const b = tune(t, CAPACITY[d]);
    out.params[d] = fromSkill(b.s, CAPACITY[d]);
    const check = rate(out.params[d], MATCHES * 2, 999);
    out.achieved[d] = Math.round(check * 1000) / 1000;
    console.log(d, JSON.stringify(out.params[d]), 'tuned', b.r.toFixed(3), 'fresh-seed', check.toFixed(3));
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  fs.writeFileSync(path.join(here, '..', 'games', 'memory', 'policy.json'), JSON.stringify(out));
}
