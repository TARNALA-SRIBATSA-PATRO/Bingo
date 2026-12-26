// Connect Four bot. Reinforcement-learned evaluation: tools/train-connect4.mjs tunes the weights of
// a linear evaluation by seeded self-play (policy.json); the bot searches with negamax alpha-beta
// (search.js) over that evaluation. Easy: depth 1 and 40% random columns. Medium: depth 4. Hard:
// iterative deepening up to depth 14 inside a node budget (about 100 ms on a desktop CPU).
// Uses only the bot's own view; nothing is hidden in this game anyway.

import policy from './policy.json' with { type: 'json' };
import { COLS, boardFromGrid, search, bestColumns } from './search.js';

const WEIGHTS = policy.weights;
export const HARD_NODES = 70000;

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

// Pure column choice for a grid (cells hold player ids). Exposed so tests and the trainer can
// measure the bot without going through a view.
export function chooseColumn(grid, me, difficulty = 'medium', rng = Math.random, weights = WEIGHTS) {
  const free = [];
  for (let c = 0; c < COLS; c++) if (!grid[0][c]) free.push(c);
  if (!free.length) return null;
  const b = boardFromGrid(grid, me);
  if (difficulty === 'easy') {
    if (rng() < 0.4) return pick(free, rng);
    return pick(bestColumns(search(b, 1, weights, 1).scores), rng);
  }
  const { scores } = difficulty === 'hard'
    ? search(b, 1, weights, 14, HARD_NODES)
    : search(b, 1, weights, 4);
  const best = bestColumns(scores);
  // Hard breaks exact ties toward the centre; medium picks at random.
  if (difficulty === 'hard') return best.reduce((a, c) => (Math.abs(c - 3) < Math.abs(a - 3) ? c : a), best[0]);
  return pick(best, rng);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId || !Array.isArray(view.grid)) return null;
  const col = chooseColumn(view.grid, botId, difficulty, rng);
  if (col === null) return null;
  const filled = view.grid.reduce((n, row) => n + row.filter(Boolean).length, 0);
  const base = filled < 2 ? 450 : 650;
  const thinkMs = Math.round(Math.min(1500, Math.max(400, base + rng() * 700 + (difficulty === 'hard' ? 150 : 0))));
  return { move: { type: 'drop', col }, thinkMs };
}
