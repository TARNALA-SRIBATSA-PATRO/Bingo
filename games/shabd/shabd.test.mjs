import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import online from './server/rules.js';
import { score, vocabulary, offlineAnswers, guessError, SIZE, TRIES } from './core.js';
import { botMove, candidates } from './bot.js';
import { split, words, istDay } from '../wordkit/akshar.js';
import { seeded, contract, BANNED } from '../wordkit/testkit.js';
import ANSWERS from './server/answers.json' with { type: 'json' };

const setup = (players = ['a', 'b'], options = {}, now = 0, r = rules) => r.setup({ players, options, rng: seeded(3), now });
const guess = (s, id, word, now = 10) => rules.apply(s, id, { type: 'guess', word }, { now });
const wrong = (s, n) => vocabulary('en').list.filter((w) => w !== s.answer).slice(0, n);

test('word lists: five letters, in the dictionary, family safe, no overlap', () => {
  for (const lang of ['en', 'hi']) {
    const vocab = vocabulary(lang);
    const off = offlineAnswers(lang);
    const srv = words(ANSWERS[lang]);
    assert.ok(off.length >= 50 && srv.length >= 50, `${lang} has enough answers`);
    for (const w of [...off, ...srv]) {
      assert.equal(split(w, lang).length, SIZE, w);
      assert.ok(vocab.set.has(w), `${w} is in the vocabulary`);
      assert.equal(guessError(w, lang), null, w);
      assert.ok(!BANNED.includes(w), w);
    }
    assert.equal(new Set([...off, ...srv]).size, off.length + srv.length, 'no repeats');
  }
});

test('marks, duplicates and the Hindi same-consonant mark', () => {
  assert.deepEqual(score('apple', 'apple', 'en'), ['hit', 'hit', 'hit', 'hit', 'hit']);
  assert.deepEqual(score('eerie', 'there', 'en'), ['near', 'miss', 'near', 'miss', 'hit']);
  assert.deepEqual(score('ppxxx', 'apple', 'en'), ['near', 'hit', 'miss', 'miss', 'miss']);
  assert.deepEqual(score('महानगर', 'महानगर', 'hi'), Array(5).fill('hit'));
  assert.equal(score('माहानगर', 'महानगर', 'hi')[0], 'part');
});

test('contract', () => contract(rules));

test('validation', () => {
  const s = setup();
  const g = (word, id = 'a') => rules.validate(s, id, { type: 'guess', word });
  assert.equal(g('zzzzz'), 'not-a-word');
  assert.equal(g('cat'), 'bad-length');
  assert.equal(g('ab1de'), 'bad-chars');
  assert.equal(g('APPLE'), null);
  assert.equal(rules.validate(guess(s, 'a', wrong(s, 1)[0]), 'a', { type: 'guess', word: wrong(s, 1)[0] }), 'already-used');
  const hi = setup(['a'], { lang: 'hi' });
  assert.equal(rules.validate(hi, 'a', { type: 'guess', word: 'महानगर' }), null);
  assert.equal(rules.validate(hi, 'a', { type: 'guess', word: 'कमल' }), 'bad-length');
});

test('hidden information: no answer and no rival letters before the end', () => {
  let s = setup();
  s = guess(s, 'b', wrong(s, 1)[0]);
  const v = rules.view(s, 'a');
  assert.equal(v.answer, null);
  assert.ok(!JSON.stringify(v).includes(s.answer));
  assert.equal(v.boards.b.rows[0].word, undefined);
  assert.equal(rules.view(s, null).boards.b.rows[0].word, undefined);
  assert.equal(rules.view(s, 'b').boards.b.rows[0].word, wrong(s, 1)[0]);
  assert.deepEqual(rules.chatSecrets(s, 'a'), [s.answer]);
});

test('fewest tries wins, then the earlier finish; a player who cannot win is stopped', () => {
  let s = setup();
  const [x] = wrong(s, 1);
  s = guess(s, 'a', s.answer, 50);
  assert.equal(s.over, true, 'b needs at least one more try than a took, so the race is decided');
  assert.deepEqual(rules.result(s).winners, ['a']);
  s = setup();
  s = guess(s, 'a', x, 1);
  s = guess(s, 'a', s.answer, 5);
  assert.equal(s.over, false);
  s = guess(s, 'b', s.answer, 90);
  assert.deepEqual(rules.result(s).winners, ['b']);
});

test('out of tries and time: a draw', () => {
  let s = setup(['a']);
  for (const w of wrong(s, TRIES)) s = guess(s, 'a', w);
  assert.equal(s.over, true);
  assert.equal(rules.result(s).draw, true);
  s = setup();
  s = rules.onDeadline(s);
  assert.equal(rules.result(s).draw, true);
  assert.equal(rules.view(s, 'a').answer, s.answer);
});

test('leaving', () => {
  let s = rules.removePlayer(setup(), 'a');
  assert.deepEqual(rules.result(s).winners, ['b']);
  s = rules.removePlayer(setup(['a', 'b', 'c']), 'a');
  assert.equal(s.over, false);
  assert.deepEqual(rules.actors(s), ['b', 'c']);
});

test('the daily word follows the date in India and is the same for everyone', () => {
  const t = Date.UTC(2026, 0, 1, 18, 29);
  assert.equal(istDay(t), '2026-01-01');
  assert.equal(istDay(t + 60000), '2026-01-02');
  const a = setup(['a'], {}, t);
  const b = rules.setup({ players: ['z'], options: {}, rng: seeded(99), now: t - 3600000 });
  assert.equal(a.answer, b.answer);
  const days = new Set(Array.from({ length: 20 }, (_, i) => setup(['a'], {}, t + i * 86400000).answer));
  assert.ok(days.size > 10);
});

test('online answers come from the server list, never the offline one', () => {
  for (let i = 0; i < 40; i++) {
    const s = online.setup({ players: ['a'], options: { word: 'random' }, rng: seeded(i + 1), now: 0 });
    assert.ok(words(ANSWERS.en).includes(s.answer));
    assert.ok(!offlineAnswers('en').includes(s.answer));
  }
});

test('bots solve legally, hard better than easy', () => {
  for (const lang of ['en', 'hi']) {
    const total = {};
    for (const d of ['easy', 'medium', 'hard']) {
      total[d] = 0;
      for (let g = 0; g < 12; g++) {
        const rng = seeded(g + 1);
        let s = rules.setup({ players: ['a'], options: { lang, word: 'random' }, rng, now: 0 });
        while (!s.over) {
          const { move } = botMove(rules.view(s, 'a'), 'a', d, rng);
          assert.equal(rules.validate(s, 'a', move), null, `${lang} ${d} ${move?.word}`);
          s = rules.apply(s, 'a', move, { now: 1 });
        }
        total[d] += rules.result(s).winners.length ? s.rows.a.length : 8;
      }
    }
    assert.ok(total.hard <= total.easy, JSON.stringify(total));
  }
  assert.ok(candidates([], 'en').length > 1000);
});
