import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, { SIZES, THEMES, findAll, line } from './index.js';
import { botMove } from './bot.js';
import { build } from './grid.js';
import { clusters, cellsOf } from './letters.js';
import { WORDS } from './words.js';

const mk = (s = 1) => { let x = s >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
const P = ['a', 'b', 'c', 'd', 'e', 'f'];
const start = (options = {}, players = ['a', 'b'], seed = 5) => rules.setup({ players, options, rng: mk(seed), now: 1000 });
const sel = (s, i) => ({ type: 'select', from: s.words[i].from, to: s.words[i].to });
const go = (s, id, move) => { assert.equal(rules.validate(s, id, move), null, `${id} ${JSON.stringify(move)}`); return rules.apply(s, id, move); };

test('Hindi words are cut into aksharas', () => {
  assert.deepEqual(clusters('घोड़ा'), ['घो', 'ड़ा'].map((c) => c.normalize('NFC')));
  assert.deepEqual(clusters('क्रिकेट'), ['क्रि', 'के', 'ट']);
  assert.deepEqual(clusters('इंद्रधनुष'), ['इं', 'द्र', 'ध', 'नु', 'ष']);
  assert.deepEqual(clusters('साँप'), ['साँ', 'प']);
  assert.deepEqual(clusters('लड्डू'), ['ल', 'ड्डू']);
  assert.deepEqual(clusters('कौआ'), ['कौ', 'आ']);
  // Plain words agree with the platform segmenter, and no cut ever loses a character.
  const seg = new Intl.Segmenter('hi', { granularity: 'grapheme' });
  for (const w of Object.values(WORDS.hi).join(' ').normalize('NFC').split(' ')) {
    const c = clusters(w);
    assert.equal(c.join(''), w);
    assert.ok(c.every((x) => !/^[\u0900-\u0903\u093A-\u094F]/u.test(x)), w);
    if (!w.includes('\u094D')) assert.deepEqual(c, [...seg.segment(w)].map((x) => x.segment), w);
  }
});

test('every language, theme and size builds a grid with each word exactly once', () => {
  for (const lang of ['en', 'hi']) for (const theme of THEMES) for (const size of Object.keys(SIZES)) for (let seed = 1; seed <= 8; seed += 1) {
    const g = build(lang, theme, size, mk(seed * 31));
    const { n, words } = SIZES[size];
    assert.equal(g.grid.length, n * n);
    assert.ok(g.grid.every(Boolean));
    assert.equal(g.words.length, words);
    for (const w of g.words) {
      assert.equal(line(w.from, w.to, n).map((i) => g.grid[i]).join(''), w.text);
      assert.equal(findAll(g.grid, n, cellsOf(w.text.toLowerCase(), lang)).length, 1);
    }
  }
});

test('same seed, same grid', () => {
  assert.deepEqual(start({ lang: 'hi' }), start({ lang: 'hi' }));
});

test('illegal moves are refused, either direction is accepted', () => {
  const s = start();
  const w = s.words[0];
  for (const m of [null, [], {}, { type: 'select' }, { type: 'select', from: -1, to: 2 }, { type: 'select', from: 0, to: 100 }, { type: 'select', from: 0.5, to: 2 }, { type: 'select', from: 0, to: 12 }, { type: 'select', from: 0, to: 0 }, { type: 'look', x: 1 }]) {
    assert.ok(rules.validate(s, 'a', m), JSON.stringify(m));
  }
  assert.equal(rules.validate(s, 'z', sel(s, 0)), 'not-in-game');
  assert.equal(rules.validate(s, 'a', { type: 'select', from: w.to, to: w.from }), null);
});

test('claim mode: the first finder takes the word and most words wins', () => {
  let s = start();
  s = go(s, 'a', sel(s, 0));
  assert.equal(rules.validate(s, 'b', sel(s, 0)), 'already-found');
  for (let i = 1; i < s.words.length; i += 1) s = go(s, i < 3 ? 'b' : 'a', sel(s, i));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['a']);
});

test('race mode: everyone finds their own; first full list wins and others stay private', () => {
  let s = start({ mode: 'race' });
  s = go(go(s, 'a', sel(s, 0)), 'b', sel(s, 0));
  const v = rules.view(s, 'b');
  assert.deepEqual(v.found.map((f) => f.by), ['b']);
  assert.equal(v.counts.a, 1);
  assert.equal(v.answers, null);
  assert.equal(rules.view(s, null).found.length, 0);
  for (let i = 1; i < s.words.length; i += 1) s = go(s, 'b', sel(s, i));
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.ok(rules.view(s, 'a').answers);
});

test('a view never holds the positions of words not yet found', () => {
  const s = start();
  const text = JSON.stringify(rules.view(s, 'a'));
  assert.ok(!text.includes('"from"'));
});

test('time limit, ties, solo and six players', () => {
  let s = start({}, P);
  assert.equal(rules.onDeadline(s, { now: s.endsAt - 1 }), s);
  s = go(go(s, 'e', sel(s, 0)), 'f', sel(s, 1));
  const r = rules.result(rules.onDeadline(s, { now: s.endsAt }));
  assert.equal(r.draw, true);
  assert.deepEqual(r.winners, ['e', 'f']);
  const solo = start({}, ['a']);
  assert.deepEqual(rules.result(rules.onDeadline(solo, { now: 1e12 })), { winners: [], draw: false, scores: { a: 0 } });
});

test('players leaving', () => {
  let s = start({}, P);
  for (const id of ['a', 'b', 'c', 'd']) s = rules.removePlayer(s, id);
  assert.equal(s.phase, 'play');
  assert.equal(rules.validate(s, 'a', sel(s, 0)), 'not-in-game');
  s = rules.removePlayer(s, 'e');
  assert.deepEqual(rules.result(s).winners, ['f']);
});

function play(levelB, seed) {
  const rng = mk(seed);
  let s = rules.setup({ players: ['a', 'b'], options: { time: 8, size: ['small', 'medium', 'large'][seed % 3], lang: seed % 2 ? 'hi' : 'en' }, rng, now: 0 });
  const at = { a: 0, b: 0 };
  const next = {};
  const level = { a: 'hard', b: levelB };
  const ask = (id) => {
    if (level[id] === 'random') {
      const n = s.n;
      next[id] = { move: { type: 'select', from: Math.floor(rng() * n * n), to: Math.floor(rng() * n * n) }, thinkMs: 1500 };
    } else next[id] = botMove(rules.view(s, id), id, level[id], rng);
    at[id] += next[id].thinkMs;
  };
  ask('a'); ask('b');
  while (s.phase === 'play') {
    const id = at.a <= at.b ? 'a' : 'b';
    if (at[id] >= s.endsAt) { s = rules.onDeadline(s, { now: s.endsAt }); break; }
    const move = next[id].move;
    if (!rules.validate(s, id, move)) s = rules.apply(s, id, move);
    ask(id);
  }
  const r = rules.result(s);
  return r.draw ? 0.5 : r.winners[0] === 'a' ? 1 : 0;
}

test('hard beats easy and random', () => {
  const rate = (b) => { let t = 0; for (let k = 1; k <= 200; k += 1) t += play(b, k); return t / 2; };
  const easy = rate('easy');
  const random = rate('random');
  console.log(`wordsearch hard vs easy ${easy}%, vs random ${random}%, vs medium ${rate('medium')}%`);
  assert.ok(easy > 85, String(easy));
  assert.ok(random > 95, String(random));
});

test('policy is small and a bot move is quick', () => {
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  const v = rules.view(start({ size: 'large', lang: 'hi' }), 'a');
  const t = performance.now();
  for (let i = 0; i < 200; i += 1) botMove(v, 'a', 'hard', mk(i));
  assert.ok((performance.now() - t) / 200 < 20);
});

test('solo hints: first letter of an unfound word, three per game, never in a race', () => {
  let s = start({}, ['a']);
  assert.deepEqual(rules.view(s, 'a').hints, []);
  assert.equal(rules.view(s, 'a').hintsLeft, 3);
  const firsts = new Set(s.words.map((w) => w.from));
  for (let k = 0; k < 3; k += 1) {
    assert.equal(rules.validate(s, 'a', { type: 'hint' }), null);
    s = rules.apply(s, 'a', { type: 'hint' }, { rng: mk(k + 1) });
  }
  const v = rules.view(s, 'a');
  assert.equal(v.hints.length, 3);
  assert.equal(new Set(s.hints.map((h) => h.word)).size, 3, 'each hint is a different word');
  assert.ok(v.hints.every((at) => firsts.has(at)));
  assert.equal(v.hintsLeft, 0);
  assert.equal(rules.validate(s, 'a', { type: 'hint' }), 'no-hints');
  assert.equal(rules.validate(s, 'a', { type: 'hint', x: 1 }), 'bad-move');
  // Finding a hinted word takes its mark away.
  const w = s.words.find((x) => x.text === s.hints[0].word);
  s = go(s, 'a', { type: 'select', from: w.from, to: w.to });
  assert.equal(rules.view(s, 'a').hints.length, 2);
  // Deterministic for the same rng.
  const a = rules.apply(start({}, ['a']), 'a', { type: 'hint' }, { rng: mk(7) });
  assert.deepEqual(a, rules.apply(start({}, ['a']), 'a', { type: 'hint' }, { rng: mk(7) }));
  // Races have none.
  const r = start();
  assert.equal(rules.validate(r, 'a', { type: 'hint' }), 'solo-only');
  assert.equal(rules.view(r, 'a').hintsLeft, 0);
  assert.deepEqual(rules.view(r, 'a').hints, []);
});
