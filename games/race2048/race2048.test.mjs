import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { slide, spawn, canMove } from './index.js';
import { botMove, chooseDir, POLICY, DEFAULT_WEIGHTS } from './bot.js';
import { playGame } from '../../tools/train-race2048.mjs';

const mkRng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const T0 = 1_000_000;
const P = ['a', 'b'];
const start = (opts = {}, players = P, seed = 5) => rules.setup({ players, options: opts, rng: mkRng(seed), now: T0 });
const withGrid = (st, id, grid, extra = {}) => ({ ...st, boards: { ...st.boards, [id]: { ...st.boards[id], grid, ...extra } } });

test('slide: merge rules', () => {
  const row = (a) => { const g = new Array(16).fill(0); a.forEach((v, i) => { g[i] = v; }); return g; };
  assert.deepEqual(slide(row([2, 2, 2, 2]), 'left').grid.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(slide(row([2, 2, 4, 0]), 'left').grid.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(slide(row([4, 2, 2, 0]), 'left').grid.slice(0, 4), [4, 4, 0, 0]);
  assert.deepEqual(slide(row([2, 2, 2, 0]), 'left').grid.slice(0, 4), [4, 2, 0, 0]);
  assert.deepEqual(slide(row([2, 2, 2, 0]), 'right').grid.slice(0, 4), [0, 0, 2, 4]);
  assert.equal(slide(row([2, 2, 4, 4]), 'left').score, 12);
  assert.equal(slide(row([2, 4, 8, 16]), 'left').moved, false);
  const col = new Array(16).fill(0); col[0] = 2; col[8] = 2;
  assert.equal(slide(col, 'up').grid[0], 4);
  assert.equal(slide(col, 'down').grid[12], 4);
});

test('setup: same seed everywhere, options, purity', () => {
  const st = start();
  assert.deepEqual(st.boards.a.grid, st.boards.b.grid);
  assert.equal(st.opts.duration, 3);
  assert.equal(st.opts.target, 1024);
  assert.equal(st.endsAt, T0 + 180000);
  assert.equal(start({ duration: 5, target: 512 }).opts.target, 512);
  assert.equal(start({ duration: 7, target: 3 }).opts.duration, 3);
  assert.deepEqual(JSON.parse(JSON.stringify(st)), st);
  assert.equal(st.boards.a.grid.filter(Boolean).length, 2);
});

test('spawn sequence depends only on own move count', () => {
  let st = start();
  const dirs = ['left', 'down', 'right', 'up'];
  const play = (id, n) => {
    for (let i = 0; i < n; i++) {
      const d = dirs.find((x) => rules.validate(st, id, { type: 'slide', dir: x }) === null);
      if (!d) break;
      st = rules.apply(st, id, { type: 'slide', dir: d }, { now: T0 + 1 });
    }
  };
  play('a', 3); play('b', 3);
  const s1 = st.boards.b.rs;
  let st2 = start(); const keep = st; st = st2; play('b', 3); play('a', 3);
  assert.equal(st.boards.b.rs, s1);
  assert.deepEqual(st.boards.b.grid, keep.boards.b.grid);
});

test('validate: hostile input and no mutation', () => {
  const st = start();
  const snap = JSON.stringify(st);
  for (const m of [null, undefined, 5, 'left', [], {}, { type: 'slide' }, { type: 'slide', dir: 'diag' }, { type: 'slide', dir: 3 }, { type: 'x', dir: 'up' }, { type: 'slide', dir: '__proto__' }]) {
    assert.equal(rules.validate(st, 'a', m), 'bad-move');
  }
  assert.equal(rules.validate(st, 'zz', { type: 'slide', dir: 'up' }), 'not-in-game');
  assert.equal(rules.validate(st, '__proto__', { type: 'slide', dir: 'up' }), 'not-in-game');
  assert.equal(rules.validate(st, 5, { type: 'slide', dir: 'up' }), 'not-in-game');
  const dir = ['up', 'down', 'left', 'right'].find((d) => rules.validate(st, 'a', { type: 'slide', dir: d }) === null);
  const nx = rules.apply(st, 'a', { type: 'slide', dir }, { now: T0 });
  assert.equal(JSON.stringify(st), snap);
  assert.equal(nx.boards.a.moves, 1);
  assert.equal(nx.boards.b.moves, 0);
  assert.equal(rules.apply(st, 'a', { type: 'slide', dir: 'bogus' }, { now: T0 }), st);
});

test('target reached wins immediately', () => {
  let st = start({ target: 512 });
  const g = new Array(16).fill(0); g[0] = 256; g[1] = 256; g[15] = 2;
  st = withGrid(st, 'b', g);
  st = rules.apply(st, 'b', { type: 'slide', dir: 'left' }, { now: T0 + 10 });
  assert.equal(st.over, true);
  assert.deepEqual(rules.result(st).winners, ['b']);
  assert.equal(rules.validate(st, 'a', { type: 'slide', dir: 'left' }), 'game-over');
  assert.deepEqual(rules.actors(st), []);
  assert.equal(rules.deadline(st), null);
});

test('time up: score, then best tile, then draw', () => {
  const run = (sa, ba, sb, bb) => {
    let st = start();
    st = { ...st, boards: { a: { ...st.boards.a, score: sa, best: ba }, b: { ...st.boards.b, score: sb, best: bb } } };
    assert.equal(rules.deadline(st), st.endsAt);
    assert.equal(rules.onDeadline(st, { now: st.endsAt - 1 }), st);
    return rules.result(rules.onDeadline(st, { now: st.endsAt }));
  };
  assert.deepEqual(run(100, 16, 50, 64).winners, ['a']);
  assert.deepEqual(run(100, 16, 100, 64).winners, ['b']);
  const d = run(100, 64, 100, 64);
  assert.equal(d.draw, true);
  assert.deepEqual(d.winners.sort(), ['a', 'b']);
});

test('no legal moves: player is out and keeps score; all out ends the game', () => {
  let st = start();
  const dead = [2, 4, 2, 4, 4, 2, 4, 2, 8, 16, 8, 16, 32, 64, 128, 0];
  const live = [2, 4, 2, 4, 4, 2, 4, 2, 8, 16, 8, 16, 32, 64, 128, 0];
  st = withGrid(st, 'a', dead, { score: 77, best: 4 });
  st = rules.apply(st, 'a', { type: 'slide', dir: 'right' }, { now: T0 + 5 });
  // cell 15 was the only gap and is full after the spawn, nothing merges: a is out
  assert.equal(st.boards.a.out, true);
  assert.equal(st.boards.a.score, 77);
  assert.deepEqual(rules.actors(st), ['b']);
  assert.equal(rules.validate(st, 'a', { type: 'slide', dir: 'up' }), 'no-moves');
  st = withGrid(st, 'b', live, { score: 10 });
  st = rules.apply(st, 'b', { type: 'slide', dir: 'right' }, { now: T0 + 6 });
  assert.equal(st.over, true);
  assert.deepEqual(rules.result(st).winners, ['a']);
});

test('apply after the deadline ends the game instead', () => {
  const st = start();
  const dir = ['up', 'down', 'left', 'right'].find((d) => rules.validate(st, 'a', { type: 'slide', dir: d }) === null);
  const nx = rules.apply(st, 'a', { type: 'slide', dir }, { now: st.endsAt + 1 });
  assert.equal(nx.over, true);
  assert.equal(nx.boards.a.moves, 0);
});

test('removePlayer: continues or ends fairly', () => {
  let st = start({}, ['a', 'b', 'c']);
  st = rules.removePlayer(st, 'c', { now: T0 });
  assert.equal(st.over, false);
  assert.deepEqual(rules.actors(st), ['a', 'b']);
  assert.equal(rules.validate(st, 'c', { type: 'slide', dir: 'up' }), 'not-in-game');
  st = rules.removePlayer(st, 'a', { now: T0 });
  assert.equal(st.over, true);
  assert.deepEqual(rules.result(st).winners, ['b']);
  assert.equal(rules.removePlayer(st, 'b', { now: T0 }), st);
  // time up never crowns a player who left, even with a higher score
  let s3 = start({}, ['a', 'b', 'c']);
  s3 = { ...s3, boards: { ...s3.boards, a: { ...s3.boards.a, score: 999 } } };
  s3 = rules.removePlayer(s3, 'a', { now: T0 });
  s3 = rules.onDeadline(s3, { now: s3.endsAt });
  assert.ok(!rules.result(s3).winners.includes('a'));
});

test('view: JSON, no rng state, spectators fine', () => {
  const st = start();
  for (const who of ['a', 'b', null, 'nobody']) {
    const v = rules.view(st, who);
    const j = JSON.stringify(v);
    assert.deepEqual(JSON.parse(j), v);
    assert.ok(!j.includes('"rs"'));
    assert.deepEqual(Object.keys(v.boards).sort(), ['a', 'b']);
  }
  assert.equal(rules.view(st, 'a').me, 'a');
  assert.equal(rules.view(st, null).me, null);
});

test('full bot-vs-bot match through the rules ends with a result', () => {
  let st = start({ duration: 2, target: 512 }, ['a', 'b'], 11);
  const rng = mkRng(3);
  let now = T0;
  let guard = 0;
  while (!st.over && guard++ < 20000) {
    for (const id of rules.actors(st)) {
      const { move, thinkMs } = botMove(rules.view(st, id), id, id === 'a' ? 'hard' : 'easy', rng);
      now += thinkMs / 2;
      if (rules.validate(st, id, move) === null) st = rules.apply(st, id, move, { now });
      if (now >= st.endsAt) st = rules.onDeadline(st, { now });
      if (st.over) break;
    }
  }
  assert.ok(st.over);
  assert.ok(rules.result(st));
});

test('bot: hard reaches 1024 in more than 60% of seeded games, trained weights not worse', () => {
  const n = 16;
  let hit = 0;
  let defHit = 0;
  for (let i = 0; i < n; i++) {
    if (playGame(POLICY.w, 2, 900 + i * 131, 2500).reached) hit++;
    if (playGame(DEFAULT_WEIGHTS, 2, 900 + i * 131, 2500).reached) defHit++;
  }
  assert.ok(hit / n > 0.6, `hard reached 1024 in ${hit}/${n}`);
  assert.ok(hit >= defHit - 2, `trained ${hit} vs default ${defHit}`);
});

test('bot: difficulty ordering, speed, legality', () => {
  const play = (lvl, seed) => {
    let g = new Array(16).fill(0); let rs = seed;
    [g, rs] = spawn(g, rs); [g, rs] = spawn(g, rs);
    const rng = mkRng(seed); let score = 0; const times = [];
    for (let m = 0; m < 400 && canMove(g); m++) {
      const view = { boards: { x: { grid: g } } };
      const t = performance.now();
      const { move, thinkMs } = botMove(view, 'x', lvl, rng);
      times.push(performance.now() - t);
      assert.ok(thinkMs >= 150 && thinkMs <= 600);
      const r = slide(g, move.dir);
      assert.ok(r.moved, 'bot picked an illegal move');
      score += r.score; [g, rs] = spawn(r.grid, rs);
    }
    times.sort((a, b) => a - b);
    return { score, worst: times[Math.floor(times.length * 0.99)] };
  };
  let easy = 0; let hard = 0; let worst = 0;
  for (let i = 0; i < 6; i++) {
    const e = play('easy', 40 + i); const h = play('hard', 40 + i);
    easy += e.score; hard += h.score; worst = Math.max(worst, e.worst, h.worst);
  }
  assert.ok(hard > easy * 1.3, `hard ${hard} vs easy ${easy}`);
  assert.ok(worst < 20, `99th percentile move ${worst.toFixed(1)} ms`);
});

test('bot: no legal move still returns a well-formed move', () => {
  const dead = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 8];
  const { move } = botMove({ boards: { x: { grid: dead } } }, 'x', 'hard', mkRng(1));
  assert.equal(move.type, 'slide');
  assert.equal(chooseDir(dead), null);
});
