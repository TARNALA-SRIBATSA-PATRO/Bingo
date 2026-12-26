import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { spec, runState } from './index.js';
import { botMove } from './bot.js';
import { generate, SIZES } from './generate.js';
import { solveRuns, runsOf, combos } from './solver.js';
import { seededRng } from '../puzzlekit/race.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'kakuro', rules, botMove });

test('kakuro: digit sets for a sum', () => {
  assert.equal(combos(2, 3).length, 1);
  assert.equal(combos(2, 10).length, 4);
  assert.equal(combos(9, 45).length, 1);
  assert.equal(combos(2, 2).length, 0);
});

test('kakuro: every puzzle has exactly one answer', () => {
  for (const level of Object.keys(SIZES)) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const p = generate(level, seededRng(seed));
      const open = p.open.map(Boolean);
      assert.equal(runsOf(p.n, open).length, p.runs.length);
      for (const run of p.runs) assert.ok(run.cells.length >= 2 && runState(p.solution, run) === 'done');
      const { solutions, exhausted } = solveRuns(p.n, p.runs, { limit: 2, budget: 100000 });
      assert.equal(exhausted, false);
      assert.deepEqual(solutions, [p.solution], `${level} ${seed}`);
    }
  }
});

test('kakuro: moves and run states', () => {
  const puzzle = { open: [0, 1, 1], runs: [{ across: true, cells: [1, 2], sum: 4 }] };
  const b = { cells: [0, 0, 0] };
  assert.equal(spec.check(b, { type: 'set', i: 0, d: 1 }, {}, puzzle), 'bad-cell');
  assert.equal(spec.check(b, { type: 'set', i: 1, d: 10 }, {}, puzzle), 'bad-digit');
  assert.equal(spec.check(b, { type: 'set', i: 1, d: 0 }, {}, puzzle), 'no-change');
  assert.equal(spec.check(b, { type: 'set', i: 1, d: 3 }, {}, puzzle), null);
  assert.equal(runState([0, 2, 2], puzzle.runs[0]), 'wrong');
  assert.equal(runState([0, 3, 1], puzzle.runs[0]), 'done');
  assert.equal(runState([0, 3, 0], puzzle.runs[0]), 'open');
  assert.equal(runState([0, 5, 0], puzzle.runs[0]), 'wrong');
});
