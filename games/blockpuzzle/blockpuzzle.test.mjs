import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { spec, trayAt } from './index.js';
import { botMove } from './bot.js';
import { N, SHAPES, WEIGHTS, fits, drop, points, stuck } from './pieces.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'blockpuzzle', rules, botMove, scoring: true });

const empty = () => new Array(N * N).fill(0);

test('blockpuzzle: shapes and fitting', () => {
  assert.equal(SHAPES.length, WEIGHTS.length);
  assert.ok(fits(empty(), 0, 9, 9));
  assert.ok(!fits(empty(), 1, 0, 9), 'off the right edge');
  assert.ok(!fits(empty(), 10, 8, 8), '3x3 off the corner');
});

test('blockpuzzle: full rows and columns clear together and score more', () => {
  const cells = empty();
  for (let k = 1; k < N; k += 1) { cells[k] = 1; cells[k * N] = 1; }
  const out = drop(cells, 0, 0, 0);
  assert.deepEqual([out.rows, out.cols], [[0], [0]]);
  assert.ok(out.cells.every((v) => !v));
  assert.equal(points(0, 0, 0), 1);
  assert.equal(points(0, 1, 1), 11);
  assert.equal(points(0, 2, 1), 31);
  assert.equal(points(0, 1, 3), 21);
});

test('blockpuzzle: the piece sequence is fixed by the seed and the next three come after all are placed', () => {
  assert.deepEqual(trayAt(1, 0), trayAt(1, 0));
  const board = { cells: empty(), tray: [0, 0, null], deal: 0, score: 0, combo: 0, lines: 0 };
  assert.equal(spec.check(board, { type: 'place', slot: 2, r: 0, c: 0 }), 'no-piece');
  assert.equal(spec.check(board, { type: 'place', slot: 0, r: 0, c: 10 }), 'no-room');
  const one = spec.play(board, { type: 'place', slot: 0, r: 0, c: 0 }, {}, {}, { seed: 1 });
  assert.equal(one.tray[0], null);
  const two = spec.play(one, { type: 'place', slot: 1, r: 5, c: 5 }, {}, {}, { seed: 1 });
  assert.deepEqual(two.tray, trayAt(1, 1));
});

test('blockpuzzle: nothing fits ends the game', () => {
  const cells = empty().map((v, i) => ((Math.floor(i / N) + i) % 2 ? 1 : 0));
  assert.ok(stuck({ cells, tray: [1, 10, null] }));
  assert.ok(!stuck({ cells, tray: [0, 10, null] }));
  let s = rules.setup({ players: ['a'], options: {}, rng: () => 0.5, now: 0 });
  s.boards.a.board = { ...s.boards.a.board, cells, tray: [0, 10, null] };
  s = rules.apply(s, 'a', { type: 'place', slot: 0, r: 0, c: 0 }, { now: 100 });
  assert.equal(rules.view(s, 'a').mine.stuck, true);
});

test('blockpuzzle: alone a stuck game offers undo or ending; in a race the player is out', () => {
  const cells = empty().map((v, i) => ((Math.floor(i / N) + i) % 2 ? 1 : 0));
  const play = (players) => {
    const s = rules.setup({ players, options: {}, rng: () => 0.5, now: 0 });
    s.boards.a.board = { ...s.boards.a.board, cells, tray: [0, 10, null] };
    return rules.apply(s, 'a', { type: 'place', slot: 0, r: 0, c: 0 }, { now: 100 });
  };
  const s = play(['a']);
  assert.equal(s.phase, 'play');
  assert.equal(s.boards.a.status, 'playing');
  assert.ok(rules.view(s, 'a').mine.canUndo);
  const back = rules.apply(s, 'a', { type: 'undo' }, { now: 200 });
  assert.deepEqual(back.boards.a.board.cells, cells);
  assert.equal(rules.view(back, 'a').mine.stuck, false);
  assert.equal(back.boards.a.at, null);
  const done = rules.apply(s, 'a', { type: 'resign' }, { now: 200 });
  assert.equal(done.phase, 'over');
  assert.equal(rules.result(done).scores.a, 1);
  const race = play(['a', 'b']);
  assert.equal(race.boards.a.status, 'out');
  assert.equal(rules.view(race, 'a').mine.stuck, false);
});
