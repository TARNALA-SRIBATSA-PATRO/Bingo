import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { spec, minMoves } from './index.js';
import { botMove } from './bot.js';
import { nextMove } from './solve.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'hanoi', rules, botMove });

test('hanoi: moves follow the rules', () => {
  const b = { pegs: [[3, 2], [1], []] };
  assert.equal(spec.check(b, { type: 'move', from: 0, to: 1 }), 'smaller-below');
  assert.equal(spec.check(b, { type: 'move', from: 2, to: 0 }), 'empty-peg');
  assert.equal(spec.check(b, { type: 'move', from: 0, to: 0 }), 'bad-move');
  assert.equal(spec.check(b, { type: 'move', from: 0, to: 3 }), 'bad-move');
  assert.equal(spec.check(b, { type: 'move', from: 1, to: 2 }), null);
});

test('hanoi: the solver finishes every size in the fewest moves', () => {
  for (let n = 3; n <= 8; n += 1) {
    let board = spec.deal(null, { discs: n }).board;
    let k = 0;
    for (let m = nextMove(board.pegs, n); m; m = nextMove(board.pegs, n)) {
      assert.equal(spec.check(board, m), null);
      board = spec.play(board, m);
      k += 1;
    }
    assert.equal(k, minMoves(n));
    assert.ok(spec.solved(board, { discs: n }));
    assert.equal(spec.progress(board, { discs: n }), 100);
  }
});
