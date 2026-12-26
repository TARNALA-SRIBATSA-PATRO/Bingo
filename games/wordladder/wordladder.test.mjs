import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { graph, shortestPath, makePuzzle, RANGE, WORD_LEN, MAX_STEPS } from './index.js';
import { botMove } from './bot.js';
import { split, wellFormed } from '../wordkit/akshar.js';
import { seeded, contract, BANNED } from '../wordkit/testkit.js';

const setup = (players = ['a', 'b'], options = {}) => rules.setup({ players, options, rng: seeded(12), now: 0 });
const step = (s, id, word, now = 10) => rules.apply(s, id, { type: 'step', word }, { now });
const walk = (s, id, path = shortestPath(s.options.lang, s.start, s.target), now = 10) => path.slice(1).reduce((st, w, i) => step(st, id, w, now + i), s);

test('word lists are valid and family safe', () => {
  for (const lang of ['en', 'hi']) {
    const { list } = graph(lang);
    assert.ok(list.length > 600);
    assert.equal(new Set(list).size, list.length);
    for (const w of list) {
      assert.ok(wellFormed(w, lang), w);
      assert.equal(split(w, lang).length, WORD_LEN[lang], w);
      assert.ok(!BANNED.includes(w), w);
    }
  }
});

test('both languages make puzzles of the asked length', () => {
  for (const lang of ['en', 'hi']) {
    for (const level of ['easy', 'medium', 'hard']) {
      for (let seed = 1; seed <= 25; seed++) {
        const p = makePuzzle(lang, level, seeded(seed));
        assert.ok(p.par >= RANGE[level][0] && p.par <= RANGE[level][1], `${lang} ${level} ${p.par}`);
        assert.equal(shortestPath(lang, p.start, p.target).length - 1, p.par);
      }
    }
  }
});

test('contract', () => contract(rules));

test('a step changes exactly one letter into a real, new word', () => {
  const s = setup();
  const g = graph('en');
  const good = g.next.get(s.start)[0];
  assert.equal(rules.validate(s, 'a', { type: 'step', word: good }), null);
  const far = g.list.find((w) => [...w].filter((c, i) => c !== s.start[i]).length > 1);
  assert.equal(rules.validate(s, 'a', { type: 'step', word: far }), 'one-letter');
  assert.equal(rules.validate(s, 'a', { type: 'step', word: `${s.start.slice(0, 3)}q` }) === null, g.next.has(`${s.start.slice(0, 3)}q`));
  assert.equal(rules.validate(s, 'a', { type: 'step', word: s.start }), 'one-letter');
  assert.equal(rules.validate(step(s, 'a', good), 'a', { type: 'step', word: s.start }), 'already-used');
  assert.equal(rules.validate(s, 'a', { type: 'undo' }), 'nothing-to-undo');
  assert.equal(rules.apply(step(s, 'a', good), 'a', { type: 'undo' }).paths.a.length, 1);
  assert.ok(MAX_STEPS > RANGE.hard[1]);
});

test('hidden information: rivals see only step counts; solution only at the end', () => {
  const s = setup();
  const good = shortestPath('en', s.start, s.target)[1];
  const t = step(s, 'b', good);
  const v = rules.view(t, 'a');
  assert.equal(v.players.b.path, null);
  assert.equal(v.players.b.steps, 1);
  assert.equal(v.solution, null);
});

test('fastest: first to arrive wins', () => {
  const s = walk(setup(), 'b');
  assert.equal(s.over, true);
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.ok(rules.view(s, 'a').solution);
});

test('shortest: a par arrival ends it; otherwise fewest steps at the finish', () => {
  let s = walk(setup(['a', 'b'], { goal: 'shortest' }), 'a');
  assert.deepEqual(rules.result(s).winners, ['a']);
  s = setup(['a', 'b'], { goal: 'shortest' });
  const best = shortestPath('en', s.start, s.target);
  const reach = (st, id, now) => walk(st, id, best, now);
  s.done.a = 5;
  s.paths.a = [...best, 'xxxx'];
  s = reach(s, 'b', 100);
  assert.deepEqual(rules.result(s).winners, ['b']);
});

test('time out and leaving', () => {
  assert.equal(rules.result(rules.onDeadline(setup())).draw, true);
  assert.deepEqual(rules.result(rules.removePlayer(setup(), 'a')).winners, ['b']);
  assert.equal(rules.removePlayer(setup(['a', 'b', 'c']), 'a').over, false);
});

test('bots arrive with legal steps', () => {
  for (const lang of ['en', 'hi']) {
    for (const d of ['easy', 'medium', 'hard']) {
      const rng = seeded(5);
      let s = rules.setup({ players: ['bot'], options: { lang }, rng, now: 0 });
      for (let k = 0; k < 300 && !s.over; k++) {
        const { move } = botMove(rules.view(s, 'bot'), 'bot', d, rng);
        if (!move) break;
        assert.equal(rules.validate(s, 'bot', move), null, JSON.stringify(move));
        s = rules.apply(s, 'bot', move, { now: k });
      }
      if (d === 'hard') assert.equal(s.paths.bot.length - 1, s.par);
    }
  }
});
