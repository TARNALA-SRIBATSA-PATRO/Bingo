// Calibrates the lightsout bot's pace (games/lightsout/policy.json) to human solve times and reports race win
// rates. Usage: node tools/train-lightsout.mjs
import rules from '../games/lightsout/index.js';
import { botMove, POLICY } from '../games/lightsout/bot.js';
import { calibrate } from './puzzle-bench.mjs';

calibrate({
  id: 'lightsout', rules, botMove, policy: POLICY, options: { difficulty: 'medium' },
  targetsSec: { easy: 70, medium: 45, hard: 25 },
  randomMoves: () => Array.from({ length: 25 }, (_, i) => ({ type: 'press', i })),
});
