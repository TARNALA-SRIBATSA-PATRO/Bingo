import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules, { generate, LEVELS } from './index.js';
import { botMove } from './bot.js';
import { press, solve, bits, TOGGLE } from './field.js';
import { seededRng } from '../puzzlekit/race.js';
import { contract } from '../puzzlekit/testkit.mjs';

contract({ id: 'lightsout', rules, botMove });

test('lightsout: a press flips the lamp and its neighbours', () => {
  assert.equal(bits(TOGGLE[0]), 3);
  assert.equal(bits(TOGGLE[2]), 4);
  assert.equal(bits(TOGGLE[12]), 5);
  assert.equal(press(press(0, 7), 7), 0);
});

test('lightsout: every board can be solved and the target is the fewest presses', () => {
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 100; seed += 1) {
      const { lights, best } = generate(level, seededRng(seed));
      let set = solve(lights);
      assert.equal(bits(set), best);
      assert.ok(best >= LEVELS[level][0] && best <= LEVELS[level][1], `${level} ${best}`);
      let m = lights;
      for (let i = 0; i < 25; i += 1) if (set & (1 << i)) m = press(m, i);
      assert.equal(m, 0);
    }
  }
});

test('lightsout: the bot presses only lamps of a shortest solution, not always the first one', () => {
  let s = rules.setup({ players: ['a'], options: { difficulty: 'hard' }, rng: seededRng(3), now: 0 });
  const set = solve(s.boards.a.board.lights);
  const picked = new Set();
  for (let k = 1; k <= 20; k += 1) {
    const { move } = botMove(rules.view(s, 'a'), 'a', 'hard', seededRng(k));
    assert.ok(set & (1 << move.i));
    picked.add(move.i);
  }
  assert.ok(picked.size > 1);
});
