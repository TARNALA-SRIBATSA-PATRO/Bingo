// Self-play trainer shared by tools/train-badminton.mjs and tools/train-tabletennis.mjs.
// Hill climbing on the hard bot's action weights: a challenger (current weights plus noise on a few
// situations) plays the current policy; it replaces it when it wins clearly. Short matches (to 11)
// keep a run within a couple of minutes.
import { makeBot, N_ACTIONS, LEVELS } from './bot.js';
import { playMatch, mkRng } from './sim.js';

const r2 = (v) => Math.round(v * 100) / 100;

export function winRate(rules, kind, polA, polB, games, seed0, dA = 'hard', dB = 'hard', options = { points: 11, games: 1 }) {
  const A = makeBot(kind, polA).botMove;
  const B = makeBot(kind, polB).botMove;
  let w = 0;
  for (let i = 0; i < games; i++) {
    // Alternate seats so the first server is not always the same bot.
    const swap = i % 2 === 1;
    const movers = swap
      ? { b: (v, id, rng) => B(v, id, dB, rng), a: (v, id, rng) => A(v, id, dA, rng) }
      : { a: (v, id, rng) => A(v, id, dA, rng), b: (v, id, rng) => B(v, id, dB, rng) };
    const out = playMatch(rules, movers, { seed: seed0 + i, options });
    if (out.result.winners[0] === 'a') w++;
  }
  return w / games;
}

export function train(rules, kind, { iters = 120, games = 40, seconds = 300, log = console.log } = {}) {
  const rng = mkRng(97);
  const keys = ['serve'];
  for (const shot of Object.keys(rulesShots(kind))) for (const h of ['h', 'l']) for (const d of ['d', 's']) keys.push(`${shot}:${h}:${d}`);
  let pol = { sigma: LEVELS.hard.sigma, weights: Object.fromEntries(keys.map(k => [k, Array(N_ACTIONS).fill(0)])) };
  const t0 = Date.now();
  let accepted = 0;
  for (let it = 0; it < iters && (Date.now() - t0) / 1000 < seconds; it++) {
    const cand = { sigma: pol.sigma, weights: {} };
    for (const k of keys) cand.weights[k] = pol.weights[k].slice();
    for (let j = 0; j < 4; j++) {
      const k = keys[Math.floor(rng() * keys.length)];
      cand.weights[k] = cand.weights[k].map(w => r2(w + (rng() - 0.5) * 1.6));
    }
    const wr = winRate(rules, kind, cand, pol, games, 1000 + it * games);
    if (wr >= 0.6) { pol = cand; accepted++; }
    if (it % 10 === 0) log(`${kind} iter ${it} accepted ${accepted} last ${wr.toFixed(2)}`);
  }
  // Drop all-zero situations to keep the file small.
  for (const k of Object.keys(pol.weights)) if (pol.weights[k].every(w => w === 0)) delete pol.weights[k];
  return pol;
}

import { KINDS } from './engine.js';
function rulesShots(kind) { return KINDS[kind].shots; }
