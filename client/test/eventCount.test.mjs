// Seasonal event goals count wins and games in every game (utils/eventCount.js): Bingo rounds as
// before, plus the other games' results with the same rate cap the server puts on offline results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countGoal, cappedResults, OTHER_MAX_PER_WINDOW, OTHER_WINDOW_MS } from '../src/utils/eventCount.js';

const bingo = [
  { result: 'win', lines: 5, calls: 14 },
  { result: 'loss', lines: 3, calls: 20 },
  { result: 'left', lines: 1, calls: 5 },
  { result: 'win', lines: 5, calls: 11 },
  { result: 'draw', lines: 4, calls: 25 }
];
const others = [
  { g: 'ludo', r: 'win', at: 1000 },
  { g: 'chess', r: 'loss', at: 2000 },
  { g: 'carrom', r: 'win', at: 3000, bot: true },
  { g: 'snakes', r: 'draw', at: 4000 }
];

test('Bingo alone counts exactly as before', () => {
  assert.equal(countGoal({ type: 'wins', target: 3 }, bingo, []), 2);
  assert.equal(countGoal({ type: 'rounds', target: 3 }, bingo, []), 4);
  assert.equal(countGoal({ type: 'lines', target: 3 }, bingo, []), 18);
  assert.equal(countGoal({ type: 'fastWin', target: 1, maxCalls: 12 }, bingo, []), 1);
});

test('wins and games played count in every game, offline bot games included', () => {
  assert.equal(countGoal({ type: 'wins' }, bingo, others), 4);
  assert.equal(countGoal({ type: 'rounds' }, bingo, others), 8);
  assert.equal(countGoal({ type: 'wins' }, [], others), 2);
});

test('lines and fast wins stay Bingo goals', () => {
  assert.equal(countGoal({ type: 'lines' }, bingo, others), 18);
  assert.equal(countGoal({ type: 'fastWin', maxCalls: 12 }, bingo, others), 1);
});

test('a burst of results from other games is capped like offline results on the server', () => {
  const burst = Array.from({ length: 100 }, (_, i) => ({ g: 'tictactoe', r: 'win', at: 10000 + i }));
  assert.equal(cappedResults(burst).length, OTHER_MAX_PER_WINDOW);
  assert.equal(countGoal({ type: 'wins' }, [], burst), OTHER_MAX_PER_WINDOW);
  // Spread over time they all count.
  const spread = Array.from({ length: 100 }, (_, i) => ({ g: 'tictactoe', r: 'win', at: i * (OTHER_WINDOW_MS / 20) }));
  assert.equal(cappedResults(spread).length, 100);
  // Junk entries never count.
  assert.equal(cappedResults([{ g: 'x', r: 'win' }, null, { r: 'left', at: 5 }]).length, 0);
});
