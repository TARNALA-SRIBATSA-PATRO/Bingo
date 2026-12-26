import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { spec, generate, solvable } from './index.js';
import { botMove } from './bot.js';
import { nextTap } from './solve.js';
import { seededRng } from '../puzzlekit/race.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'slide15', rules, botMove });

test('slide15: shuffles are solvable and the solver finishes them', () => {
  for (const n of [3, 4, 5]) {
    for (let seed = 1; seed <= 40; seed += 1) {
      let board = { tiles: generate(n, seededRng(seed)) };
      assert.ok(solvable(board.tiles, n));
      assert.equal(new Set(board.tiles).size, n * n);
      let k = 0;
      for (let i = nextTap(board.tiles, n); i >= 0 && k < 1000; i = nextTap(board.tiles, n), k += 1) board = spec.play(board, { type: 'slide', i }, { size: n });
      assert.ok(spec.solved(board), `${n}x${n} seed ${seed}`);
    }
  }
});

test('slide15: a tap slides the whole run toward the gap', () => {
  const b = { tiles: [1, 2, 0, 3, 4, 5, 6, 7, 8] };
  assert.deepEqual(spec.play(b, { type: 'slide', i: 0 }, { size: 3 }).tiles.slice(0, 3), [0, 1, 2]);
  assert.deepEqual(spec.play(b, { type: 'slide', i: 8 }, { size: 3 }).tiles, [1, 2, 5, 3, 4, 8, 6, 7, 0]);
  assert.equal(spec.check(b, { type: 'slide', i: 3 }, { size: 3 }), 'not-in-line');
  assert.equal(spec.check(b, { type: 'slide', i: 2 }, { size: 3 }), 'not-in-line');
  assert.equal(spec.check(b, { type: 'slide', i: 9 }, { size: 3 }), 'bad-move');
});
