// Nonogram bot: works the picture out from the clues by line logic, then paints it run by run.
import POLICY from './policy.json' with { type: 'json' };
import { makeBot } from '../puzzlekit/bot.js';
import { solve, lineCells } from './solver.js';

export { POLICY };

const memo = new Map();
function answer(puzzle) {
  const key = JSON.stringify(puzzle);
  if (!memo.has(key)) {
    if (memo.size > 20) memo.clear();
    memo.set(key, solve(puzzle.n, puzzle.rows, puzzle.cols));
  }
  return memo.get(key);
}

export const botMove = makeBot(POLICY, {
  next(view) {
    const { n } = view.puzzle;
    const goal = answer(view.puzzle);
    const { cells } = view.mine.board;
    if (!goal) return null;
    // A filled cell that should not be is rubbed out first.
    const wrong = cells.findIndex((v, i) => v === 1 && goal[i] !== 1);
    if (wrong >= 0) return { type: 'paint', cells: [wrong], v: 0 };
    for (let l = 0; l < 2 * n; l += 1) {
      const line = lineCells(n, l);
      const start = line.findIndex((i) => goal[i] === 1 && cells[i] !== 1);
      if (start < 0) continue;
      const run = [];
      for (let k = start; k < n && goal[line[k]] === 1; k += 1) run.push(line[k]);
      return { type: 'paint', cells: run, v: 1 };
    }
    return null;
  },
  slip(view, rng) {
    const { cells } = view.mine.board;
    const blank = cells.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
    return blank.length ? { type: 'paint', cells: [blank[Math.floor(rng() * blank.length)]], v: 1 } : null;
  },
});

export default botMove;
