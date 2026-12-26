// Shared by the word games' tests: a seeded rng and the checks every word game must pass.
import assert from 'node:assert/strict';

export function seeded(seed = 1) {
  let x = (seed % 2147483646) + 1;
  return () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
}

// Words that must never be a secret or a clue in a family game.
export const BANNED = ['sex', 'porn', 'rape', 'nude', 'drunk', 'booze', 'whore', 'slut', 'bitch', 'corpse', 'suicide', 'murder', 'opium', 'शराब', 'हत्या', 'गाली'];

// setup is deterministic, state is plain JSON, apply never mutates, bad input is refused.
export function contract(rules, options = {}) {
  for (const n of [rules.minPlayers, rules.maxPlayers]) {
    const players = Array.from({ length: n }, (_, i) => `p${i}`);
    const a = rules.setup({ players, options, rng: seeded(9), now: 1000 });
    const b = rules.setup({ players, options, rng: seeded(9), now: 1000 });
    assert.deepEqual(a, b, 'setup is deterministic');
    assert.deepEqual(JSON.parse(JSON.stringify(a)), a, 'state is plain JSON');
    assert.equal(rules.result(a), null);
    for (const move of [null, 1, 'x', {}, [], { type: 'nope' }, { type: 'word', text: 5 }, { type: 'guess', word: {} }]) {
      assert.ok(rules.validate(a, 'p0', move), `refuses ${JSON.stringify(move)}`);
    }
    assert.ok(rules.validate(a, 'stranger', { type: 'guess', word: 'apple' }));
    const before = JSON.stringify(a);
    rules.onDeadline(a, { rng: seeded(2), now: rules.deadline(a) });
    rules.removePlayer(a, 'p0', { rng: seeded(2), now: 2000 });
    assert.equal(JSON.stringify(a), before, 'never mutates');
  }
}
