// Calibrates the slide15 bot's pace (games/slide15/policy.json) to human solve times and reports race win
// rates. Usage: node tools/train-slide15.mjs
import rules from '../games/slide15/index.js';
import { botMove, POLICY } from '../games/slide15/bot.js';
import { calibrate } from './puzzle-bench.mjs';

calibrate({
  id: 'slide15', rules, botMove, policy: POLICY, options: { size: 4 },
  targetsSec: { easy: 270, medium: 180, hard: 110 },
  randomMoves: (view) => {
    const n = view.puzzle.n;
    const gap = view.mine.board.tiles.indexOf(0);
    return view.mine.board.tiles.map((_, i) => i).filter((i) => i !== gap && (i % n === gap % n || Math.floor(i / n) === Math.floor(gap / n))).map((i) => ({ type: 'slide', i }));
  },
});
