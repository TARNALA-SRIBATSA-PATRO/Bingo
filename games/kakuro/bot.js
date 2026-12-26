// Kakuro bot: solves from the clues it can see, then writes one digit at a time, shortest runs first.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { solveRuns } from './solver.js';

export { POLICY };

const memo = new Map();
function answer(puzzle) {
  const key = JSON.stringify(puzzle);
  if (!memo.has(key)) {
    if (memo.size > 20) memo.clear();
    const { solutions } = solveRuns(puzzle.n, puzzle.runs, { limit: 1, budget: 20000 });
    memo.set(key, solutions[0] || null);
  }
  return memo.get(key);
}

export const botMove = makeBot(POLICY, {
  next(view) {
    const goal = answer(view.puzzle);
    if (!goal) return null;
    const { cells } = view.mine.board;
    const wrong = cells.findIndex((d, i) => d && d !== goal[i]);
    if (wrong >= 0) return { type: 'set', i: wrong, d: goal[wrong] };
    const runs = [...view.puzzle.runs].sort((a, b) => a.cells.filter((i) => !cells[i]).length - b.cells.filter((i) => !cells[i]).length);
    for (const run of runs) {
      const i = run.cells.find((j) => !cells[j]);
      if (i !== undefined) return { type: 'set', i, d: goal[i] };
    }
    return null;
  },
  slip(view, rng) {
    const { cells } = view.mine.board;
    const blank = view.puzzle.open.map((o, i) => (o && !cells[i] ? i : -1)).filter((i) => i >= 0);
    return blank.length ? { type: 'set', i: blank[Math.floor(rng() * blank.length)], d: 1 + Math.floor(rng() * 9) } : null;
  },
});

export default botMove;
