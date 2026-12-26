import assert from 'node:assert/strict';
import { seeded, simulate, teamMatch, soloMatch } from './selfplay.js';

export { seeded, simulate, teamMatch, soloMatch };
export const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
export const start = (rules, n, options = {}, seed = 3) => rules.setup({ players: ids(n), options, rng: seeded(seed), now: 1000 });
export function play(rules, state, id, move, now = 2000) {
  assert.equal(rules.validate(state, id, move), null, `${id} ${JSON.stringify(move)}`);
  return rules.apply(state, id, move, { rng: seeded(9), now });
}
export const tick = (rules, state) => rules.onDeadline(state, { rng: seeded(11), now: rules.deadline(state) });
export const botSeats = (botMove, n, difficulty = 'hard') => ids(n).map((id) => ({ id, move: (v, me, rng) => botMove(v, me, difficulty, rng) }));
// Every seat count and difficulty plays to a result, the same way for the same seed, never slowly.
export function fullGames(rules, botMove, options = {}) {
  for (let n = rules.minPlayers; n <= rules.maxPlayers; n++) {
    for (const d of ['easy', 'medium', 'hard']) {
      const a = simulate(rules, botSeats(botMove, n, d), { options, seed: n * 31 });
      const b = simulate(rules, botSeats(botMove, n, d), { options, seed: n * 31 });
      assert.ok(a.result, `${n} ${d}`);
      assert.deepEqual(a.state, b.state, 'deterministic');
      assert.ok(a.slowest < 100, `bot move ${a.slowest}ms`);
      JSON.parse(JSON.stringify(a.state));
    }
  }
}
