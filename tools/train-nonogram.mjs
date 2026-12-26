// Calibrates the nonogram bot's pace (games/nonogram/policy.json) to human solve times and reports race win
// rates. Usage: node tools/train-nonogram.mjs
import rules from '../games/nonogram/index.js';
import { botMove, POLICY } from '../games/nonogram/bot.js';
import { calibrate } from './puzzle-bench.mjs';

calibrate({
  id: 'nonogram', rules, botMove, policy: POLICY, options: { size: 10 },
  targetsSec: { easy: 260, medium: 170, hard: 100 },
  randomMoves: (view) => view.mine.board.cells.map((v, i) => ({ type: 'paint', cells: [i], v: v === 1 ? 0 : 1 })),
});
