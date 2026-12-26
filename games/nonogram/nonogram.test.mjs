import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { spec, generate, linesDone, autoCross } from './index.js';
import { botMove } from './bot.js';
import { solve, solveLine, clueOf } from './solver.js';
import { seededRng } from '../puzzlekit/race.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'nonogram', rules, botMove, options: { size: 5 } });

test('nonogram: line logic', () => {
  assert.deepEqual(clueOf([1, 1, 2, 1, 0]), [2, 1]);
  assert.deepEqual(solveLine([0, 0, 0, 0, 0], [4]), [0, 1, 1, 1, 0]);
  assert.deepEqual(solveLine([0, 0, 0], []), [2, 2, 2]);
  assert.equal(solveLine([2, 0, 2], [2]), null);
});

test('nonogram: every puzzle has one answer, reachable line by line', () => {
  for (const n of [5, 10, 15]) {
    for (let seed = 1; seed <= 15; seed += 1) {
      const p = generate(n, seededRng(seed));
      const got = solve(n, p.rows, p.cols);
      assert.ok(got.every((v) => v === 1 || v === 2), 'fully decided');
      assert.deepEqual(got.map((v) => (v === 1 ? 1 : 0)), p.solution);
      assert.ok(linesDone(p.solution, n, p).every(Boolean));
    }
  }
});

test('nonogram: paint moves stay in one line', () => {
  const o = { size: 5 };
  const b = { cells: new Array(25).fill(0) };
  assert.equal(spec.check(b, { type: 'paint', cells: [0, 1, 2], v: 1 }, o), null);
  assert.equal(spec.check(b, { type: 'paint', cells: [0, 5, 10], v: 2 }, o), null);
  assert.equal(spec.check(b, { type: 'paint', cells: [0, 6], v: 1 }, o), 'not-in-line');
  assert.equal(spec.check(b, { type: 'paint', cells: [0, 0], v: 1 }, o), 'bad-cell');
  assert.equal(spec.check(b, { type: 'paint', cells: [25], v: 1 }, o), 'bad-cell');
  assert.equal(spec.check(b, { type: 'paint', cells: [], v: 1 }, o), 'bad-cell');
  assert.equal(spec.check(b, { type: 'paint', cells: [1], v: 3 }, o), 'bad-move');
  assert.equal(spec.check(b, { type: 'paint', cells: [1], v: 0 }, o), 'no-change');
});

test('nonogram: a fill that completes a line crosses the rest of it (option, on by default)', () => {
  const puzzle = { n: 3, rows: [[2], [1], []], cols: [[1], [2], []] };
  const b = { cells: new Array(9).fill(0) };
  const on = { size: 3, autocross: 'on' };
  const got = spec.play(b, { type: 'paint', cells: [0, 1], v: 1 }, on, puzzle).cells;
  // Row 0 matches [2]: its last cell is crossed. Column 0 matches [1]: the cells below are crossed.
  assert.deepEqual(got, [1, 1, 2, 2, 0, 0, 2, 0, 0]);
  assert.deepEqual(spec.play(b, { type: 'paint', cells: [0, 1], v: 1 }, { size: 3, autocross: 'off' }, puzzle).cells, [1, 1, 0, 0, 0, 0, 0, 0, 0]);
  // Rubbing out a cross never brings it straight back.
  assert.deepEqual(spec.play({ cells: got }, { type: 'paint', cells: [2], v: 0 }, on, puzzle).cells[2], 0);
  assert.deepEqual(autoCross(got, 3, puzzle, [4]), got);
  assert.equal(rules.setup({ players: ['a'], options: {}, rng: seededRng(1), now: 0 }).options.autocross, 'on');
});
