// Bubble Pop bots: a controller that aims the same simulation the players run (games/arcade/bot.js
// paces it and makes verified checkpoints).
//
// When the launcher is ready (and its reload pause has passed) it traces a fan of aim angles through
// the real shot physics (sim.trace: wall bounces, contact, snapping) and scores each landing cell for
// the loaded marble and, at medium and hard, the next one (a swap first): marbles popped and dropped,
// groups built, mixed neighbours and how low the cell is. Easy and medium aim with a coarser fan and
// a wobble drawn from a hash of (bot, tick), so a bot needs no memory. The hard level's weights come
// from tools/train-bubbles.mjs (policy.json).
import { hash32 } from '../arcade/core.js';
import { makeArcadeBot } from '../arcade/bot.js';
import DEF, { trace, outcome, ROWS, COLS, LOSE, AIM_MAX } from './sim.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const DEFAULT_POLICY = { pop: 10, drop: 14, adj: 3, low: 1.2, mix: 1, risk: 4 };

export const SKILL = {
  easy: { step: 70, wobble: 140, swap: false, wait: 55, blunder: 0.25 },
  medium: { step: 30, wobble: 45, swap: true, wait: 34, blunder: 0.06 },
  hard: { step: 12, wobble: 0, swap: true, wait: 20, blunder: 0 },
};

const RES = [0, 0, 0, 0];
const OUT = [0, 0, 0, 0];

function value(sim, i, col, pol) {
  if (i < 0 || i >= ROWS * COLS) return -1e6;
  outcome(sim, i, col, RES);
  const row = sim.cy + Math.floor(i / COLS);
  if (row >= LOSE) return -1e6;
  let v = RES[0] * pol.pop + RES[1] * pol.drop;
  if (!RES[0]) v += (RES[2] - 1) * pol.adj - RES[3] * pol.mix - row * pol.low;
  // Rows already close to the line make a non-popping shot risky.
  if (!RES[0] && row >= LOSE - 2) v -= pol.risk * (row - LOSE + 3) * 10;
  return v;
}

// Best [angle, swap] for this sim.
export function choose(sim, skill, pol, roll) {
  let best = -1e9; let ba = 0; let bs = false;
  const seen = new Map();
  for (let a = -AIM_MAX; a <= AIM_MAX; a += skill.step) {
    const cell = trace(sim, a, OUT);
    let k = seen.get(cell);
    if (k === undefined) {
      k = [value(sim, cell, sim.cu, pol), skill.swap && sim.nx !== sim.cu ? value(sim, cell, sim.nx, pol) - 0.5 : -1e9];
      seen.set(cell, k);
    }
    // Prefer angles near the middle of a run of angles hitting the same cell (small tie bias).
    const tie = -Math.abs(a) * 1e-4;
    if (k[0] + tie > best) { best = k[0] + tie; ba = a; bs = false; }
    if (k[1] + tie > best) { best = k[1] + tie; ba = a; bs = true; }
  }
  if (roll < skill.blunder) ba = Math.round((roll / skill.blunder) * 2 * AIM_MAX - AIM_MAX);
  return [ba, bs];
}

export function makeController({ seed, key, difficulty, policy }) {
  const skill = SKILL[difficulty] || SKILL.medium;
  const pol = { ...DEFAULT_POLICY, ...(policy || POLICY || {}) };
  return {
    act(sim) {
      if (sim.sh || !sim.al) return [];
      if (sim.t < 30 || sim.t - sim.lf < skill.wait) return [];
      // Fire only on some ticks so the rhythm varies (still no memory needed).
      const h = hash32(key ^ seed, sim.t);
      if ((h & 3) !== 0 && sim.t - sim.lf < skill.wait + 12) return [];
      const roll = (h >>> 8) / 16777216;
      const [a, swap] = choose(sim, skill, pol, roll);
      const wob = skill.wobble ? Math.round(((hash32(key, sim.t ^ 0x77) / 4294967296) * 2 - 1) * skill.wobble) : 0;
      const out = [];
      if (swap) out.push(['W', 0]);
      out.push(['S', Math.max(-AIM_MAX, Math.min(AIM_MAX, a + wob))]);
      return out;
    },
  };
}

export const { botMove } = makeArcadeBot(DEF, makeController, POLICY);
