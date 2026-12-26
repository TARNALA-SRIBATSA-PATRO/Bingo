// Tunes the Bubble Pop hard-bot weights (games/bubbles/policy.json) with a short seeded hill climb:
// each round nudges one weight and keeps the change when the total score over a fixed set of
// seeded games (both modes) goes up. Runs in about two minutes. Usage: node tools/train-bubbles.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import DEF from '../games/bubbles/sim.js';
import { makeController, DEFAULT_POLICY } from '../games/bubbles/bot.js';
import { playGame } from '../games/arcade/bot.js';
import { makeRng } from '../games/arcade/core.js';

const OUT = fileURLToPath(new URL('../games/bubbles/policy.json', import.meta.url));
const GAMES = [['levels', 101], ['levels', 202], ['levels', 303], ['endless', 404], ['endless', 505], ['endless', 606]];
const ROUNDS = Number(process.argv[2]) || 14;
const BUDGET_MS = 170000;

function evaluate(pol) {
  let s = 0;
  for (const [mode, seed] of GAMES) s += playGame(DEF, makeController, seed, 'hard', { maxTicks: 2 * 3600, policy: pol, opts: { mode } }).sc;
  return s;
}

const t0 = Date.now();
const rng = makeRng(7);
let best = { ...DEFAULT_POLICY };
let bestScore = evaluate(best);
console.log('start', bestScore);
const keys = Object.keys(best);
for (let r = 0; r < ROUNDS && Date.now() - t0 < BUDGET_MS; r++) {
  const k = keys[Math.floor(rng() * keys.length)];
  const cand = { ...best, [k]: Math.max(0, Math.round(best[k] * (0.6 + rng() * 0.8) * 100) / 100) };
  const sc = evaluate(cand);
  if (sc > bestScore) { best = cand; bestScore = sc; }
  console.log(`round ${r} ${k}=${cand[k]} -> ${sc}${sc === bestScore ? ' kept' : ''}`);
}
fs.writeFileSync(OUT, JSON.stringify(best) + '\n');
console.log('best', bestScore, JSON.stringify(best), `${Math.round((Date.now() - t0) / 1000)} s`);
