import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { neighbours, connected, winningPath, RED, BLUE } from './index.js';
import { botMove, bridges, mcts, wantsSwap } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// rng 0.1 => A is red and moves first
const start = (o = {}) => game.setup({ players: [A, B], options: o, rng: () => 0.1, now: 1000 });
const place = (cell) => ({ type: 'place', cell });
const play = (s, id, m, now = 2000) => {
  const e = game.validate(s, id, m);
  assert.equal(e, null, `${JSON.stringify(m)}: ${e}`);
  return game.apply(s, id, m, { now });
};

test('geometry: six neighbours inside, symmetric, bridges have two carriers', () => {
  for (const n of [9, 11]) {
    const nb = neighbours(n);
    const mid = Math.floor(n / 2) * n + Math.floor(n / 2);
    assert.equal(nb[mid].length, 6);
    assert.equal(nb[0].length, 2);
    assert.equal(nb[n - 1].length, 3);
    for (let i = 0; i < n * n; i++) for (const j of nb[i]) assert.ok(nb[j].includes(i));
  }
  const { pairs } = bridges(9);
  assert.equal(pairs[40].length, 6);
  for (const [b, x, y] of pairs[40]) { assert.ok(neighbours(9)[b].includes(x) && neighbours(9)[b].includes(y)); }
});

test('setup and options', () => {
  const s = start();
  assert.equal(s.red, A); assert.equal(s.turn, A);
  assert.equal(s.board.length, 81);
  assert.equal(game.setup({ players: [A, B], rng: () => 0.9 }).red, B);
  assert.equal(start({ size: 11 }).board.length, 121);
  assert.throws(() => start({ size: 13 }));
  assert.throws(() => start({ swap: 'yes' }));
  assert.throws(() => game.setup({ players: [A] }));
  assert.equal(game.deadline(s), 31000);
  assert.deepEqual(game.actors(s), [A]);
});

test('validation', () => {
  const s = start();
  assert.equal(game.validate(s, B, place(0)), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', place(0)), 'not-a-player');
  for (const bad of [null, 3, [], {}, { type: 'place' }, { type: 'place', cell: 81 }, { type: 'place', cell: -1 }, { type: 'place', cell: 2.5 }, { type: 'place', cell: '4' }, { type: 'place', cell: 4, x: 1 }, { type: 'swap', x: 1 }]) {
    assert.notEqual(game.validate(s, A, bad), null, JSON.stringify(bad));
  }
  assert.equal(game.validate(s, A, { type: 'swap' }), 'no-swap');
  const t = play(s, A, place(40));
  assert.equal(s.board[40], 0, 'apply does not mutate');
  assert.equal(game.validate(t, B, place(40)), 'cell-taken');
});

test('swap rule: blue takes over the first stone and colour', () => {
  let s = start();
  s = play(s, A, place(40));
  assert.equal(game.view(s, B).canSwap, true);
  s = play(s, B, { type: 'swap' });
  assert.equal(s.red, B); assert.equal(s.blue, A);
  assert.equal(s.turn, A, 'the first player now moves as blue');
  assert.equal(s.board[40], RED);
  assert.equal(game.validate(s, A, { type: 'swap' }), 'no-swap');
  s = play(s, A, place(41));
  assert.equal(s.board[41], BLUE);
  assert.equal(game.view(s, B).canSwap, false);
  // swap off
  let t = start({ swap: false });
  t = play(t, A, place(40));
  assert.equal(game.view(t, B).canSwap, false);
  assert.equal(game.validate(t, B, { type: 'swap' }), 'no-swap');
});

test('win: red joins top and bottom, blue joins left and right', () => {
  let s = start({ size: 9, swap: false });
  // red down column 0, blue along row 8 except the last cell... blue plays elsewhere
  for (let r = 0; r < 9 && s.phase === 'play'; r++) {
    s = play(s, A, place(r * 9));
    if (s.phase === 'play') s = play(s, B, place(r * 9 + 5));
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, A);
  assert.equal(s.reason, 'connected');
  assert.equal(s.path.length, 9);
  assert.deepEqual(game.result(s).winners, [A]);
  assert.equal(game.result(s).draw, false);
  // blue on a row
  const b = Array(81).fill(0);
  for (let c = 0; c < 9; c++) b[36 + c] = BLUE;
  assert.ok(connected(b, 9, BLUE));
  assert.ok(!connected(b, 9, RED));
  assert.equal(winningPath(b, 9, BLUE).length, 9);
  // a zig-zag chain using the (r+1, c-1) neighbour
  const z = Array(81).fill(0);
  for (let r = 0; r < 9; r++) z[r * 9 + (8 - r)] = RED;
  assert.ok(connected(z, 9, RED));
});

test('a full board always has exactly one winner', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = mulberry32(seed);
    const b = Array(81).fill(0).map(() => (rng() < 0.5 ? RED : BLUE));
    assert.notEqual(connected(b, 9, RED), connected(b, 9, BLUE));
  }
});

test('timeouts place a random stone; three in a row forfeit; leaving', () => {
  let s = start();
  s = game.onDeadline(s, { rng: () => 0.5, now: 50000 });
  assert.equal(s.board.filter(Boolean).length, 1);
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.turn, B);
  s = game.onDeadline(s, { rng: () => 0.2 });
  s = game.onDeadline(s, { rng: () => 0.2 });
  s = game.onDeadline(s, { rng: () => 0.2 });
  assert.equal(s.phase, 'play');
  s = game.onDeadline(s, { rng: () => 0.2 });
  assert.equal(s.phase, 'over'); assert.equal(s.winner, B); assert.equal(s.reason, 'timeout');
  const l = game.removePlayer(start(), B);
  assert.equal(l.winner, A); assert.equal(l.left, B); assert.equal(l.reason, 'left');
  assert.equal(game.removePlayer(l, A), l);
  assert.equal(game.deadline(l), null);
});

test('random games end with a winner and are deterministic', () => {
  const run = (seed) => {
    let s = game.setup({ players: [A, B], options: { size: seed % 2 ? 9 : 11 }, rng: mulberry32(seed), now: 0 });
    const rng = mulberry32(seed + 100);
    while (s.phase === 'play') {
      const empty = s.board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
      const m = s.moves === 1 && rng() < 0.5 && game.view(s, s.turn).canSwap ? { type: 'swap' } : place(empty[Math.floor(rng() * empty.length)]);
      s = play(s, s.turn, m);
    }
    return s;
  };
  for (let seed = 1; seed <= 20; seed++) assert.ok(run(seed).winner);
  assert.deepEqual(run(5), run(5));
});

test('bot: legal from its own view at every level, under 100 ms (hard)', () => {
  for (const size of [9, 11]) for (const lv of ['easy', 'medium', 'hard']) {
    let s = game.setup({ players: [A, B], options: { size }, rng: () => 0.1, now: 0 });
    const rng = mulberry32(2);
    const times = [];
    for (let i = 0; i < 16 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      const t0 = performance.now();
      const r = botMove(v, s.turn, lv, rng);
      times.push(performance.now() - t0);
      assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
      assert.equal(game.validate(s, s.turn, r.move), null);
      s = game.apply(s, s.turn, r.move, { now: i });
    }
    times.sort((x, y) => x - y);
    assert.ok(times[Math.floor(times.length / 2)] < 100, `${size} ${lv} median ${times[Math.floor(times.length / 2)]}`);
  }
  assert.equal(botMove(game.view(start(), A), B, 'hard'), null);
  assert.equal(botMove(null, A), null);
});

test('bot wins at once and blocks a one-move win', () => {
  const s = start({ swap: false });
  s.board = Array(81).fill(0);
  for (let r = 0; r < 8; r++) s.board[r * 9 + 2] = RED; // red needs the bottom cell 74
  for (let c = 0; c < 3; c++) s.board[9 * 3 + 5 + c] = BLUE;
  s.moves = 11;
  assert.ok([73, 74].includes(botMove(game.view(s, A), A, 'hard', mulberry32(1)).move.cell));
  s.board[73] = BLUE; // only 74 wins for red now
  s.turn = B;
  const m = botMove(game.view(s, B), B, 'hard', mulberry32(1)).move;
  assert.equal(m.cell, 74);
});

test('swap choice: central stones are taken over, corner stones are not', () => {
  const b = Array(81).fill(0);
  b[40] = RED;
  assert.equal(wantsSwap(b, 9), true);
  const c = Array(81).fill(0);
  c[0] = RED;
  assert.equal(wantsSwap(c, 9), false);
  const r = mcts(Int8Array.from(b), 9, BLUE, 40, mulberry32(1), { playouts: 300, ms: 1000 });
  assert.ok(r.cell >= 0 && r.cell < 81 && r.cell !== 40);
});

test('hard beats easy and random', () => {
  const rng = mulberry32(8);
  let vsEasy = 0, vsRand = 0;
  const G = 6;
  for (let g = 0; g < G; g++) for (const opp of ['easy', 'random']) {
    let s = game.setup({ players: [A, B], options: { size: 9 }, rng: () => (g % 2 ? 0.1 : 0.9), now: 0 });
    while (s.phase === 'play') {
      const v = game.view(s, s.turn);
      let m;
      if (s.turn === A) m = botMove(v, A, 'hard', rng).move;
      else if (opp === 'easy') m = botMove(v, B, 'easy', rng).move;
      else { const e = v.board.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0); m = place(e[Math.floor(rng() * e.length)]); }
      s = game.apply(s, s.turn, m, { now: 0 });
    }
    if (s.winner === A) { if (opp === 'easy') vsEasy++; else vsRand++; }
  }
  assert.ok(vsEasy >= G - 1, `hard vs easy ${vsEasy}/${G}`);
  assert.equal(vsRand, G, `hard vs random ${vsRand}/${G}`);
});

test('policy.json is small and well formed', () => {
  const url = new URL('./policy.json', import.meta.url);
  assert.ok(fs.statSync(url).size < 60000);
  const p = JSON.parse(fs.readFileSync(url, 'utf8')).p;
  for (const k of ['c', 'raveK', 'priorN', 'bridgeP']) assert.ok(Number.isFinite(p[k]), k);
});
