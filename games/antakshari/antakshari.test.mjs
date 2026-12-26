import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { wordList, chainKey, keyCandidates, firstKey, OPTIONS, MIN_LEN } from './index.js';
import { botMove } from './bot.js';
import { wellFormed, lengthOf } from '../wordkit/akshar.js';
import { seeded, contract, BANNED } from '../wordkit/testkit.js';

const setup = (players = ['a', 'b'], options = {}) => rules.setup({ players, options, rng: seeded(1), now: 0 });
const say = (s, id, text) => rules.apply(s, id, { type: 'word', text }, { now: 5 });

test('word lists are valid and family safe', () => {
  for (const lang of OPTIONS.lang.values) {
    for (const c of OPTIONS.category.values) {
      const { list } = wordList(lang, c);
      assert.ok(list.length >= 150, `${lang} ${c} ${list.length}`);
      assert.equal(new Set(list).size, list.length);
      for (const w of list) {
        assert.ok(wellFormed(w, lang), w);
        assert.ok(lengthOf(w, lang) >= MIN_LEN[lang], w);
        assert.ok(!BANNED.includes(w), w);
        assert.ok(wordList(lang, 'any').set.has(w), `${w} is also in any`);
      }
    }
  }
});

test('contract', () => contract(rules));

test('the chain letter', () => {
  assert.equal(keyCandidates('delhi', 'en')[0], 'i');
  assert.equal(keyCandidates('पानी', 'hi')[0], 'न');
  assert.equal(keyCandidates('कमल', 'hi')[0], 'ल');
  assert.equal(keyCandidates('मित्र', 'hi')[0], 'र');
  assert.equal(firstKey('प्रयाग'), 'प');
  assert.equal(chainKey('box', 'en', 'food', new Set(['box'])), 'o');
});

test('turns, letters, repeats and categories', () => {
  let s = setup(['a', 'b'], { category: 'cities' });
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'agra' }), 'not-your-turn');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'mango' }), 'not-a-word');
  s = say(s, 'a', 'Agra');
  assert.equal(s.key, 'a');
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'delhi' }), 'wrong-letter');
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'agra' }), 'already-used');
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'ajmer' }), null);
});

test('timeouts and passes cost lives; the last player standing wins', () => {
  let s = setup(['a', 'b', 'c']);
  s = rules.onDeadline(s, { now: 100 });
  assert.equal(s.lives.a, 1);
  assert.equal(s.turn, 'b');
  assert.equal(rules.deadline(s), 100 + 20000);
  s = rules.apply(s, 'b', { type: 'pass' }, { now: 200 });
  assert.equal(s.lives.b, 1);
  s = setup(['a', 'b'], { lives: 1 });
  s = rules.onDeadline(s, { now: 1 });
  assert.deepEqual(rules.result(s).winners, ['b']);
});

test('leaving', () => {
  let s = rules.removePlayer(setup(['a', 'b', 'c']), 'a', { now: 9 });
  assert.equal(s.turn, 'b');
  s = rules.removePlayer(s, 'b', { now: 10 });
  assert.deepEqual(rules.result(s).winners, ['c']);
  assert.equal(rules.maxPlayers, 8);
  assert.equal(setup(Array.from({ length: 8 }, (_, i) => `p${i}`)).order.length, 8);
});

test('bots play a whole legal game in every language and category', () => {
  for (const lang of OPTIONS.lang.values) {
    for (const category of OPTIONS.category.values) {
      const rng = seeded(7);
      let s = rules.setup({ players: ['x', 'y'], options: { lang, category }, rng, now: 0 });
      for (let k = 0; k < 2000 && !s.over; k++) {
        const id = s.turn;
        const { move, thinkMs } = botMove(rules.view(s, id), id, k % 2 ? 'hard' : 'easy', rng);
        assert.ok(thinkMs <= 6000);
        assert.equal(rules.validate(s, id, move), null, JSON.stringify(move));
        s = rules.apply(s, id, move, { now: k });
      }
      assert.equal(s.over, true);
    }
  }
});
