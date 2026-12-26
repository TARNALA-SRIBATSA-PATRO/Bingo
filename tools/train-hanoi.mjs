// Calibrates the hanoi bot's pace (games/hanoi/policy.json) to human solve times and reports race win
// rates. Usage: node tools/train-hanoi.mjs
import rules from '../games/hanoi/index.js';
import { botMove, POLICY } from '../games/hanoi/bot.js';
import { calibrate } from './puzzle-bench.mjs';

calibrate({
  id: 'hanoi', rules, botMove, policy: POLICY, options: { discs: 5 },
  targetsSec: { easy: 110, medium: 70, hard: 45 },
  randomMoves: (view) => [0, 1, 2].flatMap((from) => [0, 1, 2].map((to) => ({ type: 'move', from, to }))).filter(({ from, to }) => {
    const a = view.mine.board.pegs[from];
    const b = view.mine.board.pegs[to];
    return from !== to && a.length && (!b.length || b[b.length - 1] > a[a.length - 1]);
  }),
});
