// Gem Match bots: a controller that swaps on the same simulation the players run (games/arcade/
// bot.js paces it and makes verified checkpoints).
//
// Every level waits a moment once the board is still, as a person would. The hard level tries every
// swap one step ahead (clears and falls of the tiles already on the board; it never looks at the
// refills still to come) and scores the outcome with weights learned by tools/train-match3.mjs
// (policy.json). Easy mostly picks any legal swap; medium takes the biggest clear, with slips.
// Choices are drawn from a hash of (bot, move number), so a bot needs no memory.
import { hash32 } from '../arcade/core.js';
import { makeArcadeBot } from '../arcade/bot.js';
import DEF, { N, ROW, COL, BOMB, swapCells, validSwaps, findClear, stepPoints, collapse, kindOf, specialOf } from './sim.js';
import POLICY from './policy.json' with { type: 'json' };

export { POLICY };
export const DEFAULT_POLICY = { score: 1, goal: 20, line: 30, bomb: 60, fired: 20, low: 2, future: 1, kept: 10 };

export const SKILL = {
  easy: { wait: 170, random: 0.85 },
  medium: { wait: 100, random: 0.3 },
  hard: { wait: 55, random: 0, look: true },
};

// The outcome of one swap, without refills.
export function lookAhead(sim, arg) {
  const [a, b] = swapCells(arg);
  const g = sim.g.slice();
  const t = g[a]; g[a] = g[b]; g[b] = t;
  const out = { score: 0, goal: 0, line: 0, bomb: 0, fired: 0, tiles: 0, low: Math.floor(b / N), future: 0, kept: 0 };
  let sa = b; let sb = a;
  for (let cs = 1; cs <= 8; cs++) {
    const f = findClear(g, sa, sb);
    if (!f) break;
    out.score += stepPoints(f, cs);
    out.tiles += f.cl.length;
    for (const c of f.cl) if (kindOf(g[c]) === sim.gk) out.goal++;
    for (const [, v] of f.mk) {
      const sp = specialOf(v);
      if (sp === ROW || sp === COL) out.line++;
      else if (sp === BOMB) out.bomb++;
    }
    out.fired += f.fired.length;
    collapse(g, f.cl, f.mk);
    sa = -1; sb = -1;
  }
  out.goal = Math.min(out.goal, Math.max(0, sim.gn));
  out.future = Math.min(12, validSwaps(g).length);
  for (const v of g) if (specialOf(v)) out.kept++;
  return out;
}

export function scoreMove(f, pol) {
  return f.score * pol.score + f.goal * pol.goal + f.line * pol.line + f.bomb * pol.bomb
    + f.fired * pol.fired + f.low * pol.low + f.future * pol.future + f.kept * pol.kept;
}

export function chooseSwap(sim, skill, pol, roll) {
  const moves = validSwaps(sim.g);
  if (!moves.length) return -1;
  if (roll < skill.random) return moves[Math.floor((roll / skill.random) * moves.length) % moves.length];
  let best = moves[0];
  let bs = -Infinity;
  for (const arg of moves) {
    let s;
    if (skill.look) s = scoreMove(lookAhead(sim, arg), pol);
    else {
      const [a, b] = swapCells(arg);
      const g = sim.g.slice();
      const t = g[a]; g[a] = g[b]; g[b] = t;
      s = findClear(g, b, a).cl.length;
    }
    if (s > bs) { bs = s; best = arg; }
  }
  return best;
}

export function makeController({ seed, key, difficulty, policy }) {
  const skill = SKILL[difficulty] || SKILL.medium;
  const pol = { ...DEFAULT_POLICY, ...(policy || POLICY || {}) };
  return {
    act(sim) {
      if (sim.ph !== 0 || sim.t - sim.it < skill.wait) return [];
      const roll = hash32(key ^ seed, sim.mn + 1) / 4294967296;
      const arg = chooseSwap(sim, skill, pol, roll);
      return arg < 0 ? [] : [['M', arg]];
    },
  };
}

export const { botMove } = makeArcadeBot(DEF, makeController, POLICY);
