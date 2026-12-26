// Spectators (server/social.js g:watch) get view(state, null). For every game with two or more
// seats, play a few short games with the game's own easy bots and check at each step that the
// spectator view holds nothing private to one seat: hands, ships, roles, secret words, hidden picks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAll, playStates, findLeaks } from './spectatorLeak.mjs';

// Viewer-shaped fields that differ per seat but are not secrets.
const ALLOWED = {
  senapati: ['me'],        // the spectator's own seat index (-1: none)
  spotdiff: ['deadline']   // each seat's own round clock
};

const games = await loadAll();

test('the leak check finds a spectator view that shows one seat\'s secrets', async () => {
  const g = games.get('seabattle') || games.get('rummy');
  assert.ok(g, 'a hidden-information game is loaded');
  const leaky = { ...g.rules, view: (s, id) => g.rules.view(s, id === null ? 'p1x' : id) };
  let found = 0;
  for await (const { state, ids } of playStates({ ...g, rules: leaky }, 2, 7, 12)) found += findLeaks(leaky, state, ids).length;
  assert.ok(found > 0, 'a spectator who sees seat 1\'s view is caught');
});

for (const [id, g] of [...games].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (g.maxPlayers < 2) continue;
  test(`${id}: the spectator view reveals nothing hidden`, async () => {
    const counts = [...new Set([Math.max(2, g.minPlayers), Math.min(g.maxPlayers, Math.max(g.minPlayers, 3))])];
    const allowed = new Set(ALLOWED[id] || []);
    for (const seats of counts) {
      for (let seed = 1; seed <= 2; seed++) {
        for await (const { state, ids } of playStates(g, seats, seed, 30)) {
          const leaks = findLeaks(g.rules, state, ids).filter(l => !allowed.has(l.path));
          assert.deepEqual(leaks, [], `${id} with ${seats} seats, seed ${seed}`);
        }
      }
    }
  });
}
