import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { PENALTY_MS, HINT_MS, COUNT, MINUTES } from './index.js';
import { makePair, hits, APART, HIT_HALF, SHIFT } from './diff.js';
import { botMove, seen } from './bot.js';
import { boxOf, inside, THEMES } from '../scenes/scene.js';
import { mkRng, race, play } from '../../tools/race-sim.mjs';

const start = (options = {}, players = ['a', 'b'], seed = 3) => rules.setup({ players, options, rng: mkRng(seed), now: 1000 });
const tap = (d) => ({ type: 'tap', x: d.x, y: d.y });
const put = (s, id, move, now = 2000) => { assert.equal(rules.validate(s, id, move), null); return rules.apply(s, id, move, { now, rng: mkRng(1) }); };
const miss = (s) => {
  for (let x = 5; x < 1200; x += 37) for (let y = 5; y < 900; y += 37) if (!s.diffs.some((d) => hits(d, x, y))) return { type: 'tap', x, y };
  throw new Error('no empty spot');
};
const key = (it) => it.join(',');

test('pairs are deterministic', () => {
  assert.deepEqual(makePair(mkRng(8), 'market', 7), makePair(mkRng(8), 'market', 7));
  assert.deepEqual(start(), start());
});

test('every difference is real, visible, apart and inside its tap area', () => {
  const types = new Set();
  for (const theme of THEMES) for (let seed = 1; seed <= 40; seed += 1) {
    const count = [5, 7, 10][seed % 3];
    const p = makePair(mkRng(seed), theme, count);
    assert.equal(p.diffs.length, count);
    const l = new Set(p.left.map(key));
    const r = new Set(p.right.map(key));
    const odd = [...p.left.filter((it) => !r.has(key(it))), ...p.right.filter((it) => !l.has(key(it)))];
    // Every changed object belongs to exactly one difference and every difference has one.
    const used = new Set();
    for (const it of odd) {
      const d = p.diffs.findIndex((a) => hits(a, it[1], it[2]) && Math.hypot(a.x - it[1], a.y - it[2]) < APART / 2);
      assert.ok(d >= 0, `${theme} ${seed}: unexplained change`);
      used.add(d);
      const b = boxOf(it);
      assert.ok(inside(b) && Math.min(b.w, b.h) >= 30, 'big enough to see');
    }
    assert.equal(used.size, count, `${theme} ${seed}`);
    for (let i = 0; i < count; i += 1) {
      const a = p.diffs[i];
      types.add(a.type);
      assert.ok(a.hw >= HIT_HALF && a.hh >= HIT_HALF);
      for (let j = i + 1; j < count; j += 1) assert.ok(Math.hypot(a.x - p.diffs[j].x, a.y - p.diffs[j].y) >= APART - SHIFT[1] * 0.75);
    }
    assert.equal(seen({ left: p.left, right: p.right }).length, count, `${theme} ${seed}: the bot can see them all`);
  }
  assert.equal(types.size, 3);
});

test('options are clamped', () => {
  const s = start({ difficulty: 'x', picture: 'x', hints: 99 });
  assert.equal(s.options.difficulty, 'medium');
  assert.equal(s.diffs.length, COUNT.medium);
  assert.equal(s.hints.a, 1);
});

test('views never carry the seed or unfound positions', () => {
  let s = start();
  s = put(s, 'a', tap(s.diffs[2]));
  for (const id of ['a', 'b', null]) {
    const v = rules.view(s, id);
    for (const k of ['diffs', 'ends', 'found', 'seed']) assert.ok(!(k in v), k);
    assert.equal(v.reveal, null);
    const text = JSON.stringify({ ...v, left: null, right: null });
    assert.ok(!text.includes('"hw"') || id === 'a', 'only the finder sees a mark');
    assert.ok(!text.includes('"type"'));
  }
  assert.equal(rules.view(s, 'a').mine.found.length, 1);
  assert.equal(rules.view(s, 'b').mine.found.length, 0);
  assert.equal(rules.view(s, 'b').counts.a, 1);
});

test('right taps mark, wrong taps cost time, repeats are free', () => {
  let s = start();
  const end = s.ends.a;
  s = put(s, 'a', tap(s.diffs[0]));
  assert.equal(s.ends.a, end);
  assert.equal(rules.validate(s, 'a', tap(s.diffs[0])), 'already-found');
  s = put(s, 'a', miss(s));
  assert.equal(s.ends.a, end - PENALTY_MS);
  assert.equal(s.ends.b, end);
  assert.equal(rules.view(s, 'a').mine.miss.count, 1);
  assert.equal(rules.view(s, 'a').deadline, end - PENALTY_MS);
});

test('a hint marks one and costs time, and runs out', () => {
  let s = start({ hints: 1 });
  const end = s.ends.a;
  s = put(s, 'a', { type: 'hint' });
  assert.equal(s.found.a.length, 1);
  assert.equal(rules.view(s, 'a').mine.found[0].hint, true);
  assert.equal(s.ends.a, end - HINT_MS);
  assert.equal(rules.validate(s, 'a', { type: 'hint' }), 'no-hints');
});

test('hostile moves are refused', () => {
  const s = start();
  for (const move of [null, 'tap', [], {}, { type: 'tap' }, { type: 'tap', x: -1, y: 1 }, { type: 'tap', x: 1, y: NaN }, { type: 'tap', x: '4', y: 4 },
    { type: 'tap', x: 1, y: 1, z: 1 }, { type: 'look', x: 1 }, { type: 'hint', k: 0 }, { type: 'reveal' }]) assert.ok(rules.validate(s, 'a', move), JSON.stringify(move));
  assert.equal(rules.validate(s, 'zz', { type: 'look' }), 'not-in-game');
});

test('first to find all wins; solo; clocks; leaving', () => {
  let s = start({ difficulty: 'easy' }, ['a']);
  for (const d of [...s.diffs]) s = put(s, 'a', tap(d));
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 5 } });
  assert.equal(rules.view(s, 'a').reveal.length, 5);
  assert.equal(rules.validate(s, 'a', { type: 'look' }), 'game-over');

  let t = start({}, ['a', 'b']);
  t = put(t, 'a', miss(t));
  t = put(t, 'b', tap(t.diffs[0]));
  assert.equal(rules.deadline(t), t.ends.a);
  t = rules.onDeadline(t, { now: t.ends.a });
  assert.equal(t.status.a, 'out');
  assert.deepEqual(rules.actors(t), ['b']);
  t = rules.onDeadline(t, { now: t.ends.b });
  assert.deepEqual(rules.result(t).winners, ['b']);

  const u = start({}, ['a', 'b', 'c', 'd']);
  const v = rules.removePlayer(u, 'a', { now: 2 });
  assert.equal(rules.result(v), null);
  assert.deepEqual(rules.result(rules.removePlayer(rules.removePlayer(v, 'b', { now: 3 }), 'c', { now: 3 })).winners, ['d']);
  const alone = start({}, ['a']);
  assert.deepEqual(rules.result(rules.onDeadline(alone, { now: 1000 + MINUTES.medium * 60000 })), { winners: [], draw: false, scores: { a: 0 } });
});

test('bot plays legally from its view, finishes at a human pace, hard beats easy', () => {
  const bot = (d) => (v, id, r) => botMove(v, id, d, r);
  const s = start();
  const t = performance.now();
  const out = botMove(rules.view(s, 'a'), 'a', 'hard', mkRng(1));
  assert.ok(performance.now() - t < 100);
  assert.ok(out.thinkMs >= 2000 && out.thinkMs <= 6000);
  assert.equal(rules.validate(s, 'a', out.move), null);
  const solo = play(rules, {}, { a: bot('hard') }, mkRng(4));
  assert.ok(solo.now > 30000 && rules.result(solo.state));
  assert.ok(race(rules, {}, bot('hard'), bot('easy'), 60, mkRng(1)).a >= 45);
});
