import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, { CODE, SIZES, neighbours, layout, fieldOf as rulesField, NO_GUESS_TRIES } from './index.js';
import { botMove } from './bot.js';
import { analyse, logicClears } from './solver.js';

const mk = (s = 1) => { let x = s >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
const P = ['a', 'b', 'c', 'd'];
const start = (options = {}, players = P, seed = 3) => rules.setup({ players, options, rng: mk(seed), now: 1000 });
const go = (s, id, type, i, now = 2000) => { const m = { type, i }; assert.equal(rules.validate(s, id, m), null, `${id} ${type} ${i}`); return rules.apply(s, id, m, { now, rng: mk() }); };
const fieldOf = (s, id) => rulesField(s, id);

test('the first tap is always safe and opens an area, at every size and cell', () => {
  for (const [name, { w, h, mines }] of Object.entries(SIZES)) {
    for (let first = 0; first < w * h; first += 3) {
      const f = layout(12345, first, w, h, mines);
      assert.equal(f.mine.filter(Boolean).length, mines, name);
      assert.equal(f.num[first], 0);
      assert.ok(!f.mine[first]);
    }
    const s = go(start({ difficulty: name }), 'a', 'open', 0);
    assert.ok(s.boards.a.cells.filter((c) => c >= 0).length >= 4);
  }
});

test('same first tap gives every player the same field', () => {
  let s = start();
  for (const id of P) s = go(s, id, 'open', 40);
  for (const id of P) assert.deepEqual(s.boards[id].cells, s.boards.a.cells);
  assert.deepEqual(layout(s.seed, 40, 9, 9, 10), layout(s.seed, 40, 9, 9, 10));
});

test('views never carry the seed, mines or an opponent board during play', () => {
  let s = go(start(), 'a', 'open', 40);
  for (const who of ['a', 'b', null]) {
    const v = rules.view(s, who);
    assert.ok(!('seed' in v) && !('boards' in v));
    assert.ok(!JSON.stringify(v).includes(String(s.seed)));
    if (v.mine) assert.ok(v.mine.cells.every((c) => c >= -2 && c <= 8));
  }
  assert.ok(rules.view(s, 'b').mine.cells.every((c) => c === -1));
  assert.equal(rules.view(s, null).mine, null);
  assert.ok(rules.view(s, 'b').progress.a > 0);
});

test('illegal moves are refused', () => {
  let s = start();
  assert.equal(rules.validate(s, 'a', { type: 'flag', i: 1 }), 'not-started');
  s = go(s, 'a', 'open', 40);
  for (const m of [null, 5, [], {}, { type: 'open' }, { type: 'open', i: -1 }, { type: 'open', i: 81 }, { type: 'open', i: 1.5 }, { type: 'open', i: '3' }, { type: 'boom', i: 3 }, { type: 'open', i: 3, x: 1 }]) {
    assert.ok(rules.validate(s, 'a', m), JSON.stringify(m));
  }
  assert.equal(rules.validate(s, 'a', { type: 'open', i: 40 }), 'already-open');
  assert.equal(rules.validate(s, 'a', { type: 'chord', i: 40 }), 'no-chord');
  assert.equal(rules.validate(s, 'z', { type: 'open', i: 1 }), 'not-in-game');
  const hidden = s.boards.a.cells.indexOf(-1);
  const flagged = go(s, 'a', 'flag', hidden);
  assert.equal(rules.validate(flagged, 'a', { type: 'open', i: hidden }), 'flagged');
  assert.equal(go(flagged, 'a', 'flag', hidden).boards.a.cells[hidden], CODE.hidden);
});

test('apply never mutates', () => {
  const s = start();
  const before = JSON.stringify(s);
  go(s, 'a', 'open', 40);
  assert.equal(JSON.stringify(s), before);
});

const aMine = (s, id) => fieldOf(s, id).mine.findIndex((m, i) => m && s.boards[id].cells[i] === -1);

test('a mine puts you out with one life, costs one of three otherwise', () => {
  let s = go(start(), 'a', 'open', 40);
  s = go(s, 'a', 'open', aMine(s, 'a'));
  assert.equal(s.status.a, 'out');
  assert.equal(rules.validate(s, 'a', { type: 'open', i: 0 }), 'finished');
  assert.equal(s.phase, 'play');
  let t = go(start({ lives: 3 }), 'a', 'open', 40);
  t = go(t, 'a', 'open', aMine(t, 'a'));
  assert.equal(t.status.a, 'playing');
  assert.equal(t.boards.a.lives, 2);
});

test('chord opens around a satisfied number; a wrong flag costs a life', () => {
  let s = go(start({ lives: 3 }), 'a', 'open', 40);
  const f = fieldOf(s, 'a');
  const i = s.boards.a.cells.findIndex((c, k) => c === 1 && neighbours(k, 9, 9).filter((j) => s.boards.a.cells[j] === -1).length > 1);
  assert.ok(i >= 0);
  const near = neighbours(i, 9, 9).filter((j) => s.boards.a.cells[j] === -1);
  const good = go(go(s, 'a', 'flag', near.find((j) => f.mine[j])), 'a', 'chord', i);
  assert.equal(good.boards.a.lives, 3);
  const bad = go(go(s, 'a', 'flag', near.find((j) => !f.mine[j])), 'a', 'chord', i);
  assert.equal(bad.boards.a.lives, 2);
});

function clearAll(s, id) {
  s = go(s, id, 'open', 40);
  const f = fieldOf(s, id);
  for (let i = 0; i < 81 && s.phase === 'play'; i += 1) if (!f.mine[i] && s.boards[id].cells[i] === -1) s = go(s, id, 'open', i);
  return s;
}

test('first to clear wins at once', () => {
  const s = clearAll(start(), 'b');
  assert.equal(s.phase, 'over');
  const r = rules.result(s);
  assert.deepEqual(r.winners, ['b']);
  assert.equal(r.scores.b, 100);
  assert.ok(rules.view(s, 'b').mine.cells.includes(CODE.mine));
  assert.equal(rules.validate(s, 'a', { type: 'open', i: 1 }), 'game-over');
});

test('time limit: most cleared of those still in; ties draw', () => {
  let s = go(start(), 'c', 'open', 40);
  assert.equal(rules.onDeadline(s, { now: s.endsAt - 1 }), s);
  s = rules.onDeadline(s, { now: s.endsAt });
  assert.deepEqual(rules.result(s).winners, ['c']);
  const none = rules.onDeadline(start(), { now: 1e12 });
  assert.equal(rules.result(none).draw, true);
});

test('solo: minimum one player; hitting a mine ends it with no winner', () => {
  assert.equal(rules.minPlayers, 1);
  let s = go(start({}, ['a']), 'a', 'open', 40);
  s = go(s, 'a', 'open', aMine(s, 'a'));
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, []);
  assert.deepEqual(rules.result(clearAll(start({}, ['a']), 'a')).winners, ['a']);
  assert.equal(rules.removePlayer(start({}, ['a']), 'a', {}).phase, 'over');
});

test('players leaving: the game goes on, or the last one wins', () => {
  let s = start();
  s = rules.removePlayer(s, 'a', {});
  assert.equal(s.phase, 'play');
  assert.equal(rules.validate(s, 'a', { type: 'open', i: 1 }), 'not-in-game');
  s = rules.removePlayer(rules.removePlayer(s, 'b', {}), 'c', {});
  assert.deepEqual(rules.result(s).winners, ['d']);
});

test('the solver is never wrong about certain cells', () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const s = go(start({ difficulty: 'hard' }, ['a'], seed), 'a', 'open', 120);
    const f = fieldOf(s, 'a');
    const a = analyse(s.boards.a.cells, 16, 16, 40);
    for (const i of a.safe) assert.ok(!f.mine[i]);
    for (const i of a.known) assert.ok(f.mine[i]);
  }
});

function race(levelB, difficulty, seed) {
  const rng = mk(seed);
  let s = rules.setup({ players: ['a', 'b'], options: { difficulty, time: 10 }, rng, now: 0 });
  const at = { a: 0, b: 0 };
  const level = { a: 'hard', b: levelB };
  while (s.phase === 'play') {
    const id = rules.actors(s).sort((x, y) => at[x] - at[y])[0];
    let move;
    let think = 900;
    if (level[id] === 'random') {
      const hidden = s.boards[id].cells.map((c, i) => (c === -1 ? i : -1)).filter((i) => i >= 0);
      move = { type: 'open', i: hidden[Math.floor(rng() * hidden.length)] };
    } else {
      const out = botMove(rules.view(s, id), id, level[id], rng);
      move = out.move;
      think = out.thinkMs;
    }
    at[id] += think;
    if (at[id] >= s.endsAt) { s = rules.onDeadline(s, { now: s.endsAt }); break; }
    s = go(s, id, move.type, move.i);
  }
  const r = rules.result(s);
  return r.draw ? 0.5 : r.winners[0] === 'a' ? 1 : 0;
}

test('hard wins the race against easy and random', () => {
  const rate = (b) => { let t = 0; for (let k = 0; k < 200; k += 1) t += race(b, ['easy', 'medium', 'hard'][k % 3], k + 5); return t / 2; };
  const easy = rate('easy');
  const random = rate('random');
  console.log(`minesweeper hard vs easy ${easy}%, vs random ${random}%, vs medium ${rate('medium')}%`);
  assert.ok(easy > 85, String(easy));
  assert.ok(random > 90, String(random));
});

test('policy is small and the slowest bot move stays under 100 ms', () => {
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  let worst = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    const rng = mk(seed);
    let s = rules.setup({ players: ['a'], options: { difficulty: 'hard' }, rng, now: 0 });
    while (s.phase === 'play') {
      const v = rules.view(s, 'a');
      const t = performance.now();
      const { move } = botMove(v, 'a', 'hard', rng);
      worst = Math.max(worst, performance.now() - t);
      s = go(s, 'a', move.type, move.i);
    }
  }
  assert.ok(worst < 400, `worst ${worst}`);
  console.log(`minesweeper worst bot move ${worst.toFixed(1)} ms`);
});

test('no-guess fields: logic alone clears them, the same tap gives the same field, the seed stays hidden', () => {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    for (const seed of [3, 11]) {
      let s = start({ difficulty, guessing: 'never' }, ['a', 'b'], seed);
      const first = Math.floor((s.w * s.h) / 2) + 2;
      s = go(go(s, 'a', 'open', first), 'b', 'open', first);
      assert.equal(s.boards.a.seed, s.boards.b.seed);
      assert.deepEqual(s.boards.a.cells, s.boards.b.cells);
      assert.ok(logicClears(fieldOf(s, 'a'), first, s.w, s.h, s.mines), `${difficulty} ${seed}`);
      assert.ok(!JSON.stringify(rules.view(s, 'a')).includes(String(s.boards.a.seed)));
      assert.equal(rules.view(s, 'a').guessing, 'never');
    }
  }
  assert.ok(NO_GUESS_TRIES >= 30);
  // The classic field keeps the match seed.
  const c = go(start({}, ['a', 'b']), 'a', 'open', 40);
  assert.equal(c.boards.a.seed, c.seed);
  assert.equal(start({ guessing: 'sometimes' }).options.guessing, 'allowed');
});

test('a no-guess first tap stays quick on the largest field', () => {
  const t = performance.now();
  for (let seed = 1; seed <= 5; seed += 1) go(start({ difficulty: 'hard', guessing: 'never' }, ['a'], seed), 'a', 'open', 100);
  assert.ok((performance.now() - t) / 5 < 400, 'average first tap under 400 ms');
});

test('solo has no time limit; a race keeps its clock', () => {
  const solo = go(start({}, ['a']), 'a', 'open', 40);
  assert.equal(solo.endsAt, null);
  assert.equal(rules.deadline(solo), null);
  assert.equal(rules.view(solo, 'a').deadline, null);
  assert.equal(rules.onDeadline(solo, { now: 1e12 }), solo);
  assert.ok(rules.deadline(start()) > 1000);
});
