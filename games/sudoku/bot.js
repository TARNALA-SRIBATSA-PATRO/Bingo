// Sudoku Duel bot: a human-like solver. It sees only its own view (givens + its own entries) and
// solves the way a person does: naked single, hidden single, naked pair, pointing/claiming, and
// only when all of those fail, a search "guess". Time per step grows with the hardest technique
// the step needed. policy.json holds the per-technique time costs and per-difficulty speed and
// slip rates; tools/train-sudoku.mjs fits the speeds so the easy, medium and hard bots finish a
// medium classic puzzle in about 9, 6 and 4 minutes. This bot is calibrated, not trained by
// reinforcement: sudoku has no opponent to out-think, only a speed to match.
import POLICY from './policy.json' with { type: 'json' };
import { geometry, nextStep, TECH_NAMES } from './solver.js';

export { POLICY };

// The bot's board: givens and its own accepted digits. Digits still showing as wrong are ignored.
export function botGrid(view) {
  const mine = view.mine;
  if (!mine || !Array.isArray(mine.grid)) return null;
  const grid = mine.grid.slice();
  for (const i of mine.wrong || []) grid[i] = view.givens[i] ? view.givens[i] : 0;
  return grid;
}

export function stepCostMs(tech, difficulty, rng) {
  const name = TECH_NAMES[tech] || 'guess';
  const speed = POLICY.speed[difficulty] ?? POLICY.speed.medium;
  return POLICY.cost[name] * speed * (0.6 + 0.8 * rng());
}

export function botMove(view, botId, difficulty, rng) {
  if (!view || view.phase !== 'play' || !view.mine || view.status?.[botId] !== 'playing') return { move: null, thinkMs: 1000 };
  const g = geometry(view.size);
  const grid = botGrid(view);
  if (!grid) return { move: null, thinkMs: 1000 };
  const step = nextStep(g, grid);
  if (!step) return { move: null, thinkMs: 1500 };
  let d = step.d;
  const slip = POLICY.slip[difficulty] ?? POLICY.slip.medium;
  // A person one mistake from being out slows down and checks; so does the bot (no slip then).
  const lastLife = (view.mine.mistakes || 0) >= (view.maxMistakes || 3) - 1;
  if (!lastLife && rng() < slip) {
    // A slip: a plausible wrong digit (one not already in the cell's row, column or box).
    const used = new Set(g.peers[step.idx].map((j) => grid[j]));
    const alts = [];
    for (let x = 1; x <= g.n; x += 1) if (x !== d && !used.has(x)) alts.push(x);
    const pool = alts.length ? alts : [...Array(g.n).keys()].map((x) => x + 1).filter((x) => x !== d);
    d = pool[Math.floor(rng() * pool.length)];
  }
  return {
    move: { type: 'place', r: g.rowOf[step.idx], c: g.colOf[step.idx], d },
    thinkMs: Math.round(stepCostMs(step.tech, difficulty, rng)),
  };
}

export default botMove;
