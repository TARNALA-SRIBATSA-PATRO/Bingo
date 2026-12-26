// Calibrates the kakuro bot's pace (games/kakuro/policy.json) to human solve times and reports race win
// rates. Usage: node tools/train-kakuro.mjs
import rules from '../games/kakuro/index.js';
import { botMove, POLICY } from '../games/kakuro/bot.js';
import { calibrate } from './puzzle-bench.mjs';

calibrate({
  id: 'kakuro', rules, botMove, policy: POLICY, options: { difficulty: 'easy' },
  targetsSec: { easy: 150, medium: 100, hard: 60 },
  randomMoves: (view) => view.puzzle.open.flatMap((o, i) => (o ? [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== view.mine.board.cells[i]).map((d) => ({ type: 'set', i, d })) : [])),
});
