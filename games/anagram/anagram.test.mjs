import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { solutions, dictionary, points, MIN_LEN } from './index.js';
import { botMove } from './bot.js';
import { split, wellFormed, lengthOf } from '../wordkit/akshar.js';
import { seeded, contract, BANNED } from '../wordkit/testkit.js';

const setup = (players = ['a', 'b'], options = {}) => rules.setup({ players, options, rng: seeded(6), now: 0 });
const say = (s, id, word) => rules.apply(s, id, { type: 'word', word });

test('word lists are valid and family safe', () => {
  for (const lang of ['en', 'hi']) {
    const { list } = dictionary(lang);
    assert.ok(list.length > 1500);
    assert.equal(new Set(list).size, list.length);
    for (const w of list) {
      assert.ok(wellFormed(w, lang), w);
      assert.ok(lengthOf(w, lang) >= MIN_LEN[lang] && lengthOf(w, lang) <= 7, w);
      assert.ok(!BANNED.includes(w), w);
    }
  }
});

test('every tile set makes enough words', () => {
  for (const lang of ['en', 'hi']) {
    for (let seed = 1; seed <= 30; seed++) {
      const s = rules.setup({ players: ['a'], options: { lang }, rng: seeded(seed), now: 0 });
      assert.ok(s.total >= (lang === 'hi' ? 5 : 8), `${lang} ${s.tiles} ${s.total}`);
      assert.ok(s.tiles.length >= 4 && s.tiles.length <= 7);
    }
  }
});

test('contract', () => contract(rules));

test('words: from the tiles, real, once each, longer scores more', () => {
  let s = setup();
  const [w, x] = solutions(s.tiles, 'en');
  assert.equal(rules.validate(s, 'a', { type: 'word', word: w.toUpperCase() }), null);
  assert.equal(rules.validate(s, 'a', { type: 'word', word: 'qqqq' }), 'not-from-letters');
  assert.equal(rules.validate(s, 'a', { type: 'word', word: s.tiles[0] }), 'too-short');
  assert.equal(rules.validate(s, 'a', { type: 'word', word: w.repeat(3) }), 'not-from-letters');
  s = say(s, 'a', w);
  assert.equal(rules.validate(s, 'a', { type: 'word', word: w }), 'already-used');
  assert.equal(rules.validate(s, 'b', { type: 'word', word: w }), null, 'others may find it too');
  assert.ok(x);
  assert.ok(points('abcdefg', 'en') > points('abcdef', 'en'));
});

test('hidden information and end', () => {
  let s = setup();
  const [w] = solutions(s.tiles, 'en');
  s = say(s, 'a', w);
  const v = rules.view(s, 'b');
  assert.equal(v.players.a.words, null);
  assert.equal(v.players.a.count, 1);
  assert.equal(v.missed, null);
  assert.deepEqual(rules.chatSecrets(s, 'a'), [w]);
  s = rules.onDeadline(s);
  assert.deepEqual(rules.result(s).winners, ['a']);
  assert.deepEqual(rules.view(s, 'b').players.a.words, [w]);
  assert.ok(!rules.view(s, 'b').missed.includes(w));
  assert.equal(rules.result(rules.onDeadline(setup())).draw, true);
});

test('leaving', () => {
  assert.deepEqual(rules.result(rules.removePlayer(setup(), 'a')).winners, ['b']);
  assert.equal(rules.removePlayer(setup(['a', 'b', 'c']), 'a').over, false);
});

test('bots play only legal words in both languages', () => {
  for (const lang of ['en', 'hi']) {
    for (const d of ['easy', 'medium', 'hard']) {
      const rng = seeded(2);
      let s = rules.setup({ players: ['bot'], options: { lang }, rng, now: 0 });
      for (let k = 0; k < 15 && !s.over; k++) {
        const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', d, rng);
        if (!move) break;
        assert.ok(thinkMs >= 400 && thinkMs <= 6000);
        assert.equal(rules.validate(s, 'bot', move), null, move.word);
        assert.ok(split(move.word, lang).length >= MIN_LEN[lang]);
        s = rules.apply(s, 'bot', move);
      }
    }
  }
});
