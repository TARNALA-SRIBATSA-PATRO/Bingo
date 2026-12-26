// Mine Sweep bot. It sees only its own view (the numbers it has opened): it solves what is certain,
// and when nothing is, opens the cell least likely to be a mine. The guess preference and pace come
// from policy.json (tools/train-minesweeper.mjs).
//
// easy   - simple counting, slow, now and then taps a risky cell
// medium - counting and odds, rare slips
// hard   - full odds over each group of clues, no slips, quick
import policy from './policy.json' with { type: 'json' };
import { analyse } from './solver.js';
import { neighbours } from './field.js';

export const guessScore = (i, p, w, h, weights) => {
  const x = i % w;
  const y = Math.floor(i / w);
  const edges = (x === 0 || x === w - 1 ? 1 : 0) + (y === 0 || y === h - 1 ? 1 : 0);
  return p - weights.edge * edges;
};

export function botMove(view, botId, difficulty = 'medium', rng = Math.random, tuned = policy) {
  if (!view || view.phase !== 'play' || !view.mine || view.status?.[botId] !== 'playing') return { move: null, thinkMs: 1000 };
  const { w, h, mines } = view;
  const level = tuned.levels?.[difficulty] || { think: 1400, slip: 0.01 };
  const thinkMs = Math.round(level.think * (0.6 + 0.8 * rng()));
  if (!view.mine.started) {
    return { move: { type: 'open', i: Math.floor(h / 2) * w + Math.floor(w / 2) }, thinkMs };
  }
  const cells = view.mine.cells;
  const a = analyse(cells, w, h, mines, { exact: difficulty === 'hard' });
  const open = (i) => ({ move: cells[i] === -2 ? { type: 'flag', i } : { type: 'open', i }, thinkMs });
  if (rng() < level.slip) {
    const risky = [...a.unknown, ...a.known].filter((i) => cells[i] === -1 && neighbours(i, w, h).some((j) => cells[j] >= 1 && cells[j] <= 8));
    if (risky.length) return open(risky[Math.floor(rng() * risky.length)]);
  }
  if (a.safe.length) return open(a.safe[Math.floor(rng() * a.safe.length)]);
  let pool = a.unknown;
  // Every remaining cell is a certain mine: cannot happen while safe cells are left, kept for safety.
  if (!pool.length) pool = cells.map((c, i) => (c === -1 ? i : -1)).filter((i) => i >= 0);
  if (!pool.length) {
    const flag = cells.indexOf(-2);
    return flag >= 0 ? { move: { type: 'flag', i: flag }, thinkMs } : { move: null, thinkMs };
  }
  let best = Infinity;
  let pick = pool[0];
  const weights = tuned.guess || { edge: 0.02 };
  for (const i of pool) {
    const s = guessScore(i, a.prob.get(i) ?? 1, w, h, weights) + rng() * 0.001;
    if (s < best) { best = s; pick = i; }
  }
  return open(pick);
}

export default botMove;
