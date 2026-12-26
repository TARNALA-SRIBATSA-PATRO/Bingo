import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { WRONG_MS, MAX_MISTAKES } from './index.js';
import { botMove, POLICY } from './bot.js';
import { generate, geometry, search, logicSolves, TECH } from './solver.js';

let seed = 7;
const mkRng = (s = 7) => { let x = s; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
const P = ['a', 'b', 'c'];
const start = (opts = {}, players = P, s = 7) => rules.setup({ players, options: opts, rng: mkRng(s), now: 1000 });
const emptyIdx = (s) => s.givens.findIndex((d) => !d);
const place = (s, id, idx, d, now = 2000) => rules.apply(s, id, { type: 'place', r: Math.floor(idx / s.n), c: idx % s.n, d }, { now, rng: mkRng() });

test('puzzles have a unique solution and the right size and givens', () => {
  for (const size of ['classic', 'mini']) for (const diff of ['easy', 'medium', 'hard']) {
    const g = geometry(size);
    const { givens, solution } = generate(size, diff, mkRng(11));
    assert.equal(givens.length, g.cells);
    assert.equal(search(g, givens, { limit: 2 }), 1);
    for (let i = 0; i < g.cells; i += 1) if (givens[i]) assert.equal(givens[i], solution[i]);
    if (diff === 'easy') assert.ok(logicSolves(g, givens, TECH.hidden));
    if (diff === 'medium') assert.ok(logicSolves(g, givens, TECH.pointing));
  }
});

test('generation is fast enough (9x9 hard)', () => {
  const rng = mkRng(3);
  generate('classic', 'hard', rng); // warm up
  const t = performance.now();
  for (let i = 0; i < 10; i += 1) generate('classic', 'hard', rng);
  assert.ok((performance.now() - t) / 10 < 150, 'avg under 150 ms');
});

test('setup is deterministic and options validated', () => {
  const a = start({ size: 'mini', difficulty: 'easy', time: 5 });
  const b = start({ size: 'mini', difficulty: 'easy', time: 5 });
  assert.deepEqual(a, b);
  assert.equal(a.n, 6);
  assert.equal(a.endsAt - a.startedAt, 300000);
  const d = start({ size: 'huge', difficulty: 'x', time: 99 });
  assert.deepEqual(d.options, { difficulty: 'medium', size: 'classic', time: 10, mistakes: 3, hints: 1 });
});

test('correct digit accepted and locked, wrong digit costs a mistake and clears after 1s', () => {
  let s = start({ size: 'mini' });
  const i = emptyIdx(s);
  const right = s.solution[i];
  const wrongD = right === 1 ? 2 : 1;
  s = place(s, 'a', i, wrongD, 2000);
  assert.equal(s.mistakes.a, 1);
  assert.equal(rules.view(s, 'a').mine.wrong[0], i);
  assert.equal(rules.deadline(s), 2000 + WRONG_MS);
  assert.equal(rules.validate(s, 'a', { type: 'place', r: Math.floor(i / 6), c: i % 6, d: wrongD }), 'same-digit');
  s = rules.onDeadline(s, { now: 2500, rng: mkRng() });
  assert.equal(s.grids.a[i], wrongD, 'not yet due');
  s = rules.onDeadline(s, { now: 3000, rng: mkRng() });
  assert.equal(s.grids.a[i], 0);
  assert.deepEqual(s.wrong.a, []);
  s = place(s, 'a', i, right, 3100);
  assert.equal(s.grids.a[i], right);
  assert.equal(s.mistakes.a, 1);
  assert.equal(rules.validate(s, 'a', { type: 'clear', r: Math.floor(i / 6), c: i % 6 }), 'cell-locked');
  assert.equal(rules.validate(s, 'a', { type: 'place', r: Math.floor(i / 6), c: i % 6, d: right }), 'cell-locked');
  assert.equal(s.grids.b[i], 0, 'opponent copy untouched');
});

test('clear works on a pending wrong cell', () => {
  let s = start({ size: 'mini' });
  const i = emptyIdx(s);
  s = place(s, 'a', i, s.solution[i] === 1 ? 2 : 1);
  const mv = { type: 'clear', r: Math.floor(i / 6), c: i % 6 };
  assert.equal(rules.validate(s, 'a', mv), null);
  s = rules.apply(s, 'a', mv, { now: 2100 });
  assert.equal(s.grids.a[i], 0);
  assert.equal(rules.validate(s, 'a', mv), 'cell-empty');
});

test('three mistakes puts a player out; everyone out ends the game', () => {
  let s = start({ size: 'mini' }, ['a', 'b']);
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  for (let k = 0; k < MAX_MISTAKES; k += 1) s = place(s, 'a', cells[k], s.solution[cells[k]] === 1 ? 2 : 1, 2000 + k);
  assert.equal(s.status.a, 'out');
  assert.equal(rules.validate(s, 'a', { type: 'clear', r: 0, c: 0 }), 'finished');
  assert.deepEqual(rules.actors(s), ['b']);
  for (let k = 0; k < MAX_MISTAKES; k += 1) s = place(s, 'b', cells[k], s.solution[cells[k]] === 1 ? 2 : 1, 3000 + k);
  assert.equal(s.phase, 'over');
});

test('first to complete wins', () => {
  let s = start({ size: 'mini' });
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  s = place(s, 'b', cells[0], s.solution[cells[0]]);
  for (const i of cells) if (i !== cells[0]) s = place(s, 'a', i, s.solution[i], 2500);
  assert.equal(s.phase, 'play');
  s = place(s, 'a', cells[0], s.solution[cells[0]], 2600);
  assert.equal(s.phase, 'over');
  const r = rules.result(s);
  assert.deepEqual(r.winners, ['a']);
  assert.equal(r.draw, false);
  assert.equal(r.scores.a, cells.length);
  assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.validate(s, 'b', { type: 'clear', r: 0, c: 0 }), 'game-over');
});

test('time limit: most correct cells wins, ties draw, out players rank lower', () => {
  let s = start({ size: 'mini' }, ['a', 'b']);
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  s = place(s, 'a', cells[0], s.solution[cells[0]]);
  s = place(s, 'a', cells[1], s.solution[cells[1]]);
  s = place(s, 'b', cells[0], s.solution[cells[0]]);
  let t = rules.onDeadline(s, { now: s.endsAt, rng: mkRng() });
  assert.equal(t.phase, 'over');
  assert.deepEqual(rules.result(t).winners, ['a']);
  s = place(s, 'b', cells[1], s.solution[cells[1]]);
  t = rules.onDeadline(s, { now: s.endsAt, rng: mkRng() });
  assert.equal(rules.result(t).draw, true);
  // out player with more cells does not beat a live one
  let u = start({ size: 'mini' }, ['a', 'b']);
  for (let k = 0; k < 4; k += 1) u = place(u, 'a', cells[k], u.solution[cells[k]]);
  const bad = cells.slice(4, 7);
  for (const i of bad) u = place(u, 'a', i, u.solution[i] === 1 ? 2 : 1);
  assert.equal(u.status.a, 'out');
  u = place(u, 'b', cells[0], u.solution[cells[0]]);
  u = rules.onDeadline(u, { now: u.endsAt, rng: mkRng() });
  assert.deepEqual(rules.result(u).winners, ['b']);
});

test('removePlayer keeps going or forfeits', () => {
  let s = start({ size: 'mini' });
  s = rules.removePlayer(s, 'c', { now: 2000 });
  assert.equal(s.phase, 'play');
  assert.deepEqual(rules.actors(s), ['a', 'b']);
  s = rules.removePlayer(s, 'a', { now: 2100 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b']);
  assert.equal(rules.removePlayer(s, 'b', { now: 2200 }), s);
});

test('mistakes option: 5 allows five mistakes', () => {
  let s = start({ size: 'mini', mistakes: 5 });
  assert.equal(rules.view(s, 'a').maxMistakes, 5);
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  for (let k = 0; k < 4; k += 1) s = place(s, 'a', cells[k], s.solution[cells[k]] === 1 ? 2 : 1, 100 + k);
  assert.equal(s.status.a, 'playing');
  s = place(s, 'a', cells[4], s.solution[cells[4]] === 1 ? 2 : 1, 200);
  assert.equal(s.status.a, 'out');
});

test('hints: fill the correct digit, limited, equal for all, no mistake', () => {
  let s = start({ size: 'mini', hints: 1 });
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  const [i, j] = cells;
  const mv = (x) => ({ type: 'hint', r: Math.floor(x / 6), c: x % 6 });
  assert.equal(rules.validate(s, 'a', mv(i)), null);
  s = rules.apply(s, 'a', mv(i), { now: 10 });
  assert.equal(s.grids.a[i], s.solution[i]);
  assert.equal(s.mistakes.a, 0);
  assert.equal(rules.view(s, 'a').mine.hintsLeft, 0);
  assert.deepEqual(rules.view(s, 'a').mine.hinted, [i]);
  assert.equal(rules.validate(s, 'a', mv(j)), 'no-hints');
  assert.equal(rules.validate(s, 'a', mv(i)), 'cell-locked');
  assert.equal(rules.validate(s, 'b', mv(j)), null, 'b still has its own hint');
  assert.equal(rules.validate(s, 'a', { type: 'hint', r: 0, c: 0, d: 1 }), 'bad-move');
  // A hint can replace a pending wrong digit.
  s = place(s, 'b', j, s.solution[j] === 1 ? 2 : 1, 20);
  s = rules.apply(s, 'b', mv(j), { now: 30 });
  assert.equal(s.grids.b[j], s.solution[j]);
  assert.deepEqual(s.wrong.b, []);
  const off = start({ size: 'mini', hints: 0 });
  assert.equal(rules.validate(off, 'a', mv(i)), 'no-hints');
});

test('hostile input is rejected', () => {
  const s = start({ size: 'classic' });
  const i = emptyIdx(s);
  const r = Math.floor(i / 9), c = i % 9;
  const bad = [null, undefined, 5, 'x', [], {}, { type: 'nope' }, { type: 'place' }, { type: 'place', r, c, d: 0 }, { type: 'place', r, c, d: 10 },
    { type: 'place', r, c, d: 1.5 }, { type: 'place', r, c, d: '1' }, { type: 'place', r: -1, c, d: 1 }, { type: 'place', r: 9, c, d: 1 },
    { type: 'place', r: 1.2, c, d: 1 }, { type: 'place', r, c, d: 1, extra: 1 }, { type: 'clear', r, c, d: 1 }, { type: 'place', r: NaN, c, d: 1 }];
  for (const m of bad) assert.ok(rules.validate(s, 'a', m), JSON.stringify(m));
  const g = s.givens.findIndex((d) => d);
  assert.equal(rules.validate(s, 'a', { type: 'place', r: Math.floor(g / 9), c: g % 9, d: 1 }), 'given-cell');
  assert.equal(rules.validate(s, 'zzz', { type: 'place', r, c, d: 1 }), 'not-in-game');
  assert.equal(rules.validate(s, '__proto__', { type: 'clear', r, c }), 'not-in-game');
});

test('view never leaks the solution or opponents digits; JSON round-trips; pure', () => {
  let s = start({ size: 'mini' });
  const cells = s.givens.map((d, i) => (d ? -1 : i)).filter((i) => i >= 0);
  const frozen = JSON.stringify(s);
  s = place(s, 'b', cells[0], s.solution[cells[0]]);
  s = place(s, 'b', cells[1], s.solution[cells[1]] === 1 ? 2 : 1);
  assert.equal(JSON.stringify(start({ size: 'mini' })), frozen);
  const before = JSON.stringify(s);
  for (const who of ['a', 'b', null, 'stranger']) {
    const v = rules.view(s, who);
    const j = JSON.stringify(v);
    assert.deepEqual(JSON.parse(j), v);
    assert.ok(!('solution' in v) && !j.includes('"solution"') && !j.includes('"grids"'));
    if (who !== 'b') {
      assert.equal(v.mine === null || !v.mine.grid.some((d, i) => d !== s.givens[i]), true, 'no foreign digits');
      assert.equal(v.mistakes.b, 1);
      assert.ok(v.progress.b > 0);
    } else {
      assert.equal(v.mine.grid[cells[0]], s.solution[cells[0]]);
    }
    assert.ok(Object.keys(v).every((k) => !['grids', 'solution', 'wrong_'].includes(k)));
  }
  assert.equal(JSON.stringify(s), before, 'view/validate do not mutate');
});

test('bot only uses its view and solves a puzzle', () => {
  for (const size of ['mini', 'classic']) {
    let s = start({ size, difficulty: 'medium' }, ['a', 'bot'], 21);
    let now = 2000;
    const rng = mkRng(5);
    let slips = 0;
    let steps = 0;
    const ms = [];
    while (s.phase === 'play' && steps < 400) {
      const t0 = performance.now();
      const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', 'hard', rng);
      ms.push(performance.now() - t0);
      assert.ok(move && thinkMs > 0);
      assert.equal(rules.validate(s, 'bot', move), null);
      const before = s.mistakes.bot;
      s = rules.apply(s, 'bot', move, { now, rng });
      if (s.mistakes.bot > before) slips += 1;
      now += 2000; // lets wrong digits expire
      s = rules.onDeadline({ ...s, endsAt: s.endsAt }, { now, rng });
      steps += 1;
      if (s.status.bot === 'out') break;
    }
    assert.ok(Math.max(...ms) < 50, `bot step ${Math.max(...ms)} ms`);
    assert.ok(s.phase === 'over' || s.status.bot === 'out');
    if (s.status.bot !== 'out') assert.deepEqual(rules.result(s).winners, ['bot']);
  }
});

test('bot difficulty: speed ordering and expected solve time', () => {
  assert.ok(POLICY.speed.easy > POLICY.speed.medium && POLICY.speed.medium > POLICY.speed.hard);
  const mean = {};
  for (const diff of ['easy', 'medium', 'hard']) {
    let total = 0;
    const N = 6;
    for (let p = 0; p < N; p += 1) {
      let s = start({ size: 'classic', difficulty: 'medium' }, ['a', 'bot'], 100 + p);
      const rng = mkRng(p + 1);
      let now = 0;
      for (let k = 0; k < 200 && s.phase === 'play'; k += 1) {
        const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', diff, rng);
        now += thinkMs;
        s = rules.apply(s, 'bot', move, { now, rng });
        s = rules.onDeadline(s, { now: now + 1000, rng });
        if (s.status.bot === 'out') { s.status.bot = 'playing'; s.mistakes.bot = 0; }
      }
      total += now;
    }
    mean[diff] = total / N / 60000;
  }
  console.log('bot minutes on medium 9x9', mean);
  assert.ok(mean.easy > mean.medium && mean.medium > mean.hard);
  assert.ok(Math.abs(mean.medium - 6) < 2.5 && Math.abs(mean.hard - 4) < 2 && Math.abs(mean.easy - 9) < 3.5);
});
