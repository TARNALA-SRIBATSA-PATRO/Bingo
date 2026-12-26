import { test } from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import { botMove } from './bot.js';
import { PROMPTS } from './prompts.js';
import { isUnsafe } from '../partykit/text.js';
import { start, play, tick, fullGames, seeded } from '../partykit/testkit.mjs';

const spun = (n = 4, options = {}) => { const s = start(rules, n, options); return play(rules, s, s.spinner, { type: 'spin' }); };

test('every built-in prompt passes the family filter, in both languages', () => {
  for (const mode of ['kids', 'family', 'friends']) {
    for (const kind of ['truth', 'dare']) {
      assert.ok(PROMPTS[mode][kind].length >= 16, `${mode} ${kind}`);
      for (const p of PROMPTS[mode][kind]) assert.ok(p.en && p.hi && !isUnsafe(p.en) && !isUnsafe(p.hi), `${p.en} / ${p.hi}`);
    }
  }
});

test('custom prompts are filtered and stay a surprise', () => {
  const s = start(rules, 3);
  for (const text of ['drink some vodka', 'k i s s someone', 'play with a kn1fe', 'चाकू से खेलो', 'f*** this now']) {
    assert.equal(rules.validate(s, 'p1', { type: 'add', kind: 'dare', text }), 'unsafe-prompt', text);
  }
  assert.equal(rules.validate(s, 'p1', { type: 'add', kind: 'dare', text: 'hi' }), 'bad-prompt');
  const added = play(rules, s, 'p1', { type: 'add', kind: 'dare', text: 'Dance like a happy goat' });
  assert.ok(!JSON.stringify(rules.view(added, 'p2')).includes('goat'));
  assert.equal(rules.view(added, 'p2').waiting, 1);
});

test('the bottle points at another player, the same way for the same seed', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = start(rules, 5);
    const a = rules.apply(s, 'p0', { type: 'spin' }, { rng: seeded(seed), now: 1 });
    assert.deepEqual(a, rules.apply(s, 'p0', { type: 'spin' }, { rng: seeded(seed), now: 1 }));
    assert.notEqual(a.target, 'p0');
    const seat = Math.round((a.bottle.angle % 360) / 72) % 5;
    assert.equal(a.players[seat], a.target);
    assert.ok(a.bottle.angle - a.bottle.from >= 1080);
  }
});

test('choose, done, skip limits and timeouts', () => {
  let s = spun(2, { skips: 1 });
  assert.equal(rules.validate(s, s.spinner, { type: 'choose', kind: 'dare' }), 'not-your-turn');
  s = play(rules, s, s.target, { type: 'choose', kind: 'dare' });
  assert.ok(rules.view(s, 'p0').prompt.text);
  const done = play(rules, s, s.target, { type: 'done' });
  assert.equal(done.scores[s.target], 2);
  assert.equal(done.spinner, s.target);
  const skipped = play(rules, s, s.target, { type: 'skip' });
  assert.equal(skipped.scores[s.target], 0);
  assert.equal(rules.view(skipped, null).skipsLeft[s.target], 0);
  let t = start(rules, 3, { spins: 2 });
  for (let i = 0; i < 40 && t.phase !== 'over'; i++) t = tick(rules, t);
  assert.equal(t.phase, 'over');
});

test('leaving players', () => {
  const s = spun(3);
  assert.equal(rules.removePlayer(s, s.target, { now: 1 }).phase, 'spin');
  const end = rules.removePlayer(rules.removePlayer(s, 'p1', { now: 1 }), 'p2', { now: 1 });
  assert.equal(end.phase, 'over');
  assert.deepEqual(rules.result(end).winners, ['p0']);
});

test('bots finish every table size', () => fullGames(rules, botMove));
