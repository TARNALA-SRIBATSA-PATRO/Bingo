import test from 'node:test';
import assert from 'node:assert/strict';
import rules from './index.js';
import { botMove, candidates } from './bot.js';
import { lastKey, firstKey, wordLength, normalize } from './lang.js';
import { loadDict, getDict } from './dict.js';
import { readFileSync } from 'node:fs';

await Promise.all([loadDict('en'), loadDict('hi')]);
const P = ['a', 'b', 'c'];
const mk = (o = {}, p = P) => rules.setup({ players: p, options: o, now: 1000 });
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

test('dictionaries: size, clean, kept small', () => {
  const blocked = JSON.parse(readFileSync(new URL('../../server/data/blocked-words.json', import.meta.url)));
  for (const lang of ['en', 'hi']) {
    const d = getDict(lang);
    assert.ok(d.list.length > (lang === 'en' ? 4000 : 1500));
    assert.ok(readFileSync(new URL(`./words-${lang}.json`, import.meta.url)).length < 150 * 1024);
    for (const w of d.list) {
      assert.ok(wordLength(w, lang) >= (lang === 'en' ? 3 : 2), w);
      if (lang === 'en') for (const b of blocked.contains.filter((x) => !x.includes(' '))) assert.ok(!w.includes(b), w);
      assert.ok(lastKey(w, lang), w);
    }
  }
});

test('hindi chain letters', () => {
  assert.equal(lastKey('कमल', 'hi'), 'ल');
  assert.equal(lastKey('पानी', 'hi'), 'न');
  assert.equal(lastKey('विद्वान्', 'hi'), 'न');
  assert.equal(lastKey('मित्र', 'hi'), 'र');
  assert.equal(lastKey('आम', 'hi'), 'म');
  assert.equal(lastKey('कंगन', 'hi'), 'न');
  assert.equal(lastKey('गाय', 'hi'), 'य');
  assert.equal(firstKey('आम', 'hi'), 'आ');
  assert.equal(wordLength('मित्र', 'hi'), 2);
  assert.equal(normalize('क़ मल'.replace(' ', ''), 'hi'), 'कमल');
});

test('rules: chain, rejects, turn order, retry', () => {
  let s = mk();
  const j = JSON.stringify(s);
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'apple' }), 'not-your-turn');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'zzzzq' }), 'not-a-word');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'ab' }), 'too-short');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'ap1' }), 'bad-chars');
  assert.equal(rules.validate(s, 'z', { type: 'word', text: 'apple' }), 'not-in-game');
  for (const bad of [null, 5, {}, { type: 'word' }, { type: 'word', text: 5 }]) assert.equal(rules.validate(s, 'a', bad), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'x'.repeat(500) }), 'bad-chars');
  const s2 = rules.apply(s, 'a', { type: 'word', text: 'Apple ' }, { now: 2000 });
  assert.equal(JSON.stringify(s), j, 'no mutation');
  assert.equal(s2.key, 'e');
  assert.equal(s2.turn, 'b');
  assert.equal(s2.endsAt, 2000 + 15000);
  assert.equal(rules.validate(s2, 'b', { type: 'word', text: 'tiger' }), 'wrong-letter');
  assert.equal(rules.validate(s2, 'b', { type: 'word', text: 'apple' }), 'wrong-letter');
  const s3 = rules.apply(s2, 'b', { type: 'word', text: 'eagle' }, { now: 3000 });
  assert.equal(rules.validate(s3, 'c', { type: 'word', text: 'eagle' }), 'already-used');
  assert.deepEqual(JSON.parse(JSON.stringify(s3)), s3);
  // used word
  const s4 = rules.apply(s3, 'c', { type: 'word', text: 'elephant' }, { now: 3500 });
  assert.equal(rules.validate(s4, 'a', { type: 'word', text: 'elephant' }), 'wrong-letter');
  assert.equal(rules.validate(rules.apply(mk({}, ['a', 'b']), 'a', { type: 'word', text: 'eagle' }), 'b', { type: 'word', text: 'eagle' }), 'already-used');
});

test('categories', () => {
  const s = mk({ category: 'animals' });
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'tiger' }), null);
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'table' }), 'not-a-word');
  assert.equal(rules.validate(mk({ category: 'places' }), 'a', { type: 'word', text: 'delhi' }), null);
  assert.equal(rules.validate(mk({ category: 'food' }), 'a', { type: 'word', text: 'mango' }), null);
});

test('dead-end letters fall back to an earlier letter of the word', async () => {
  const { chainKey } = await import('./index.js');
  // English animals: nothing starts with x, so "fox" hands on its o.
  let s = mk({ category: 'animals' }, ['a', 'b']);
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'fox' }), null);
  s = rules.apply(s, 'a', { type: 'word', text: 'fox' }, { now: 1 });
  assert.equal(s.key, 'o');
  assert.equal(s.event.skipped, 'x');
  // A normal word keeps its last letter and has no skipped field.
  const t = rules.apply(mk({}, ['a', 'b']), 'a', { type: 'word', text: 'apple' }, { now: 1 });
  assert.equal(t.key, 'e');
  assert.equal(t.event.skipped, undefined);
  // Hindi animals: no word starts with र, so the letter before it is used.
  assert.equal(chainKey('बंदर', 'hi', 'animals', new Set(['बंदर'])), 'द');
  // Used words count: once every word for a letter is played, that letter is skipped too.
  assert.equal(chainKey('apple', 'en', 'any', new Set(['apple'])), 'e');
  // Every key handed on (when any letter has words) has an unused word.
  const { getDict } = await import('./dict.js');
  for (const lang of ['en', 'hi']) {
    for (const cat of ['any', 'places', 'food', 'animals']) {
      const d = getDict(lang);
      const list = d.list.filter((w) => cat === 'any' || d.cats[cat].has(w)).filter((w) => wordLength(w, lang) >= (lang === 'hi' ? 2 : 3));
      let dead = 0;
      for (const w of list) {
        const k = chainKey(w, lang, cat, new Set([w]));
        if (!list.some((x) => x !== w && firstKey(x, lang) === k)) dead++;
      }
      assert.ok(dead <= list.length * 0.01, `${lang}/${cat}: ${dead} dead ends`);
    }
  }
});

test('hindi game', () => {
  let s = rules.setup({ players: ['a', 'b'], options: { language: 'hi' }, now: 0 });
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'hello' }), 'bad-chars');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'क' }), 'too-short');
  s = rules.apply(s, 'a', { type: 'word', text: 'कमल' }, { now: 0 });
  assert.equal(s.key, 'ल');
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'आम' }), 'wrong-letter');
  assert.equal(rules.validate(s, 'b', { type: 'word', text: 'लड़का' }), null);
});

test('timers, lives, last standing, removePlayer', () => {
  let s = mk({ lives: 2 });
  assert.equal(rules.deadline(s), 1000 + 15000);
  s = rules.onDeadline(s, { now: 16000 });
  assert.equal(s.lives.a, 1); assert.equal(s.turn, 'b');
  s = rules.onDeadline(s, { now: 31000 });
  s = rules.onDeadline(s, { now: 46000 }); // c
  s = rules.onDeadline(s, { now: 61000 }); // a out
  assert.equal(s.lives.a, 0); assert.equal(s.turn, 'b');
  assert.equal(rules.validate(s, 'a', { type: 'word', text: 'apple' }), 'not-in-game');
  const s5 = rules.removePlayer(s, 'b', { now: 62000 });
  assert.equal(s5.over, true); assert.equal(s5.winner, 'c');
  assert.equal(rules.deadline(s5), null);
  // 4 players: the leaver's turn passes on and the game continues
  const q = rules.removePlayer(mk({}, ['a', 'b', 'c', 'd']), 'a', { now: 5 });
  assert.equal(q.over, false); assert.equal(q.turn, 'b'); assert.equal(q.endsAt, 5 + 15000);
  assert.equal(rules.validate(s5, 'c', { type: 'word', text: 'apple' }), 'game-over');
  assert.deepEqual(rules.actors(s5), []);
  let t = mk({ lives: 2 }, ['a', 'b']);
  for (let i = 0; i < 2; i++) t = rules.onDeadline(t, { now: 0 });
  assert.equal(t.over, false);
  t = rules.onDeadline(t, { now: 0 });
  assert.equal(t.over, true); assert.equal(t.winner, 'b');
  assert.equal(rules.result(t).winners.length, 1);
});

test('view is plain JSON', () => {
  const v = rules.view(mk());
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
});

function play(lang, diffs, seed, tbls) {
  const rng = seeded(seed);
  let s = rules.setup({ players: ['a', 'b'], options: { language: lang, lives: 2 }, now: 0 });
  let n = 0;
  while (!s.over && n++ < 600) {
    const who = s.turn;
    const { move } = botMove(rules.view(s), who, diffs[who], rng, tbls?.[who]);
    s = move && !rules.validate(s, who, move) ? rules.apply(s, who, move, { now: 0 }) : rules.onDeadline(s, { now: 0 });
  }
  return s;
}

test('bots only play valid words and finish games', () => {
  for (const lang of ['en', 'hi']) for (const d of ['easy', 'medium', 'hard']) {
    const s = play(lang, { a: d, b: d }, 7);
    assert.ok(s.over, `${lang} ${d}`);
    for (const w of s.words) assert.equal(rules.validate({ ...rules.setup({ players: ['a', 'b'], options: { language: lang } }), turn: w.by }, w.by, { type: 'word', text: w.text }) === 'not-a-word', false);
  }
});

test('bot strength: hard beats medium beats easy', () => {
  const rate = (A, B, lang = 'en') => {
    let w = 0; const N = 60;
    for (let i = 0; i < N; i++) {
      const sw = i % 2;
      const s = play(lang, sw ? { a: B, b: A } : { a: A, b: B }, 100 + i);
      if (s.winner === (sw ? 'b' : 'a')) w++;
    }
    return w / N;
  };
  const hm = rate('hard', 'medium'), me = rate('medium', 'easy'), he = rate('hard', 'easy');
  console.log('win rates en: hard>medium', hm, 'medium>easy', me, 'hard>easy', he);
  assert.ok(hm > 0.5 && me > 0.5 && he > 0.7);
});

test('learned letter table does not hurt: hard+policy vs hard without policy', () => {
  let w = 0; const N = 80;
  for (let i = 0; i < N; i++) {
    const sw = i % 2;
    const t = sw ? { a: {en:{},hi:{}}, b: undefined } : { a: undefined, b: {en:{},hi:{}} };
    const s = play('en', { a: 'hard', b: 'hard' }, 500 + i, t);
    if (s.winner === (sw ? 'b' : 'a')) w++;
  }
  console.log('hard with policy vs hard without policy', w / N);
  assert.ok(w / N >= 0.45);
});

test('bot speed and no dictionary', () => {
  const s = rules.setup({ players: ['a', 'b'], options: {}, now: 0 });
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) botMove(rules.view(s), 'a', 'hard', Math.random);
  assert.ok((performance.now() - t0) / 50 < 50);
  const r = botMove(rules.view(s), 'a', 'hard', () => 0.9);
  assert.ok(r.thinkMs >= 1200 && r.thinkMs <= 6000);
  assert.ok(candidates(rules.view(s), 'easy').length < candidates(rules.view(s), 'hard').length);
});
