import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { HOLES, POINTS, N_HOLES, NB, JUMP, SEATS, opposite, allMoves, movesFrom, HOME_LIMIT, TURN_CAP, FORFEIT_TIMEOUTS } from './index.js';
import { botMove, evaluate } from './bot.js';

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
const start = (n = 2, o = {}) => game.setup({ players: IDS.slice(0, n), options: o, rng: mulberry32(1), now: 1000 });
const at = (a, c) => HOLES.findIndex((h) => h.a === a && h.c === c);
const mv = (...path) => ({ type: 'move', path });
const empty = (s) => { s.board = new Array(N_HOLES).fill(0); return s; };

test('geometry: 121 holes, six points of 10, opposite points, bottom first', () => {
  assert.equal(N_HOLES, 121);
  assert.equal(POINTS.length, 6);
  for (const p of POINTS) assert.equal(p.cells.length, 10);
  assert.equal(new Set(POINTS.flatMap((p) => p.cells)).size, 60);
  // point 0 is at the bottom of the screen, point 3 at the top
  assert.ok(POINTS[0].cells.every((i) => HOLES[i].y > 6));
  assert.ok(POINTS[3].cells.every((i) => HOLES[i].y < -6));
  for (let p = 0; p < 6; p++) {
    assert.equal(POINTS[opposite(p)].k, POINTS[p].k);
    assert.equal(POINTS[opposite(p)].s, -POINTS[p].s);
  }
  // neighbours are symmetric
  for (let i = 0; i < N_HOLES; i++) for (let d = 0; d < 6; d++) if (NB[i][d] >= 0) assert.equal(NB[NB[i][d]][(d + 3) % 6], i);
});

test('setup for 2..6 players, seats and options', () => {
  for (let n = 2; n <= 6; n++) {
    const s = start(n);
    assert.deepEqual(Object.values(s.seats), SEATS[n]);
    for (let k = 0; k < n; k++) assert.equal(s.board.filter((v) => v === k + 1).length, 10);
    assert.equal(s.board.filter(Boolean).length, 10 * n);
    assert.deepEqual(game.actors(s), ['p1']);
  }
  assert.equal(start().options.turnTime, 30);
  assert.equal(game.deadline(start()), 31000);
  assert.equal(start(2, { turnTime: 60 }).options.turnTime, 60);
  assert.throws(() => start(2, { turnTime: 45 }));
  assert.throws(() => start(2, { turnTime: '30' }));
  assert.throws(() => game.setup({ players: ['a'], options: {} }));
  assert.throws(() => game.setup({ players: ['a', 'a'], options: {} }));
  assert.throws(() => game.setup({ players: IDS.concat('p7'), options: {} }));
});

test('steps and jump chains; illegal paths rejected', () => {
  const s = empty(start());
  const o = at(0, 0);
  s.board[o] = 1;
  s.board[at(1, 0)] = 2;               // east neighbour
  s.board[at(3, 0)] = 1;               // to jump again from (2,0)
  s.board[at(-3, 0)] = 2;              // opponent piece elsewhere
  // step to an empty neighbour
  assert.equal(game.validate(s, 'p1', mv(o, at(0, 1))), null);
  // single jump over any marble
  assert.equal(game.validate(s, 'p1', mv(o, at(2, 0))), null);
  // chain of two jumps
  assert.equal(game.validate(s, 'p1', mv(o, at(2, 0), at(4, 0))), null);
  // jumping over nothing
  assert.equal(game.validate(s, 'p1', mv(o, at(0, 2))), 'nothing-to-jump');
  // step then jump is not allowed (a step is only ever one hop)
  assert.equal(game.validate(s, 'p1', mv(o, at(0, 1), at(0, 3))), 'illegal-move');
  // revisit in a chain
  assert.equal(game.validate(s, 'p1', mv(o, at(2, 0), o)), 'illegal-move');
  // landing on a taken hole
  assert.equal(game.validate(s, 'p1', mv(o, at(1, 0))), 'hole-taken');
  assert.equal(game.validate(s, 'p1', mv(at(1, 0), at(1, 1))), 'not-your-marble');
  assert.equal(game.validate(s, 'p2', mv(at(1, 0), at(1, 1))), 'not-your-turn');
  const t = game.apply(s, 'p1', mv(o, at(2, 0), at(4, 0)), { now: 5000 });
  assert.equal(t.board[o], 0);
  assert.equal(t.board[at(4, 0)], 1);
  assert.equal(s.board[o], 1, 'apply does not mutate');
  assert.equal(t.turn, 'p2');
  assert.equal(t.deadline, 35000);
  // movesFrom lists every reachable landing once
  const dests = movesFrom(s.board, o).map((m) => m.path[m.path.length - 1]);
  assert.equal(new Set(dests).size, dests.length);
  assert.ok(dests.includes(at(4, 0)));
});

test('hostile input', () => {
  const s = start();
  const bad = [null, 5, 'x', [], {}, { type: 'move' }, { type: 'move', path: 'ab' }, { type: 'move', path: [1] },
    { type: 'move', path: [1, 2], x: 1 }, { type: 'jump', path: [1, 2] }, { type: 'move', path: new Array(61).fill(1) }];
  for (const m of bad) assert.equal(game.validate(s, 'p1', m), 'bad-move', JSON.stringify(m));
  for (const p of [[-1, 2], [1.5, 2], [0, 121], ['1', 2], [0, null]]) assert.equal(game.validate(s, 'p1', mv(...p)), 'bad-hole');
  assert.equal(game.validate(s, 'zz', mv(0, 1)), 'not-a-player');
  assert.throws(() => game.apply(s, 'p1', mv(0, 1)));
  const legal = game.view(s).legal;
  for (const p of legal) assert.equal(game.validate(s, 'p1', mv(...p)), null);
});

test('win when the target is full with at least one own marble; blockers count', () => {
  const s = empty(start());
  const tgt = POINTS[3].cells; // p1 (point 0) aims for point 3
  // nine holes held: seven by p1, two by p2 (anti-blocking: they count)
  tgt.slice(0, 7).forEach((i) => { s.board[i] = 1; });
  tgt.slice(7, 9).forEach((i) => { s.board[i] = 2; });
  const last = tgt[9];
  const from = NB[last].find((n) => n >= 0 && s.board[n] === 0 && !tgt.includes(n));
  s.board[from] = 1;
  s.board[POINTS[0].cells[0]] = 2;
  const t = game.apply(s, 'p1', mv(from, last), { now: 2000 });
  assert.equal(t.phase, 'over');
  assert.equal(t.winner, 'p1');
  assert.equal(t.reason, 'home');
  const r = game.result(t);
  assert.deepEqual(r.winners, ['p1']);
  assert.equal(r.scores.p1, 8);
  assert.equal(game.validate(t, 'p2', mv(0, 1)), 'game-over');
  assert.equal(game.deadline(t), null);
  // a target full of only other marbles does not win
  const u = empty(start());
  tgt.slice(0, 9).forEach((i) => { u.board[i] = 2; });
  const f2 = NB[last].find((n) => n >= 0 && !tgt.includes(n));
  u.board[f2] = 1; u.board[last] = 0;
  const v = game.apply(u, 'p1', mv(f2, last), { now: 2000 });
  assert.equal(v.phase, 'over'); // the tenth is p1's own, so it is a win with one own marble
  assert.equal(v.winner, 'p1');
});

test('a player still at home after the home limit is out', () => {
  let s = start(3);
  s.turns.p1 = HOME_LIMIT - 1;
  // p1 moves a front marble but leaves others at home
  const m = game.view(s).legal.find((p) => p.length === 2);
  s = game.apply(s, 'p1', mv(...m), { now: 2000 });
  assert.ok(s.out.includes('p1'));
  assert.equal(s.outReason.p1, 'stalled');
  assert.equal(s.board.filter((v) => v === 1).length, 0);
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 'p2');
  // in a two-player game the other player wins
  let t = start(2);
  t.turns.p1 = HOME_LIMIT - 1;
  t = game.apply(t, 'p1', mv(...game.view(t).legal[0]), { now: 2000 });
  assert.equal(t.phase, 'over');
  assert.equal(t.winner, 'p2');
  // a home marble boxed in by other marbles (no legal move) is not stalling
  let u = empty(start(2));
  const tip = POINTS[0].cells.find((i) => HOLES[i].c === 8);
  u.board[tip] = 1;
  for (let i = 0; i < N_HOLES; i++) if (i !== tip && POINTS[0].cells.includes(i)) u.board[i] = 2;
  const free = at(0, 0);
  u.board[free] = 1;
  assert.equal(movesFrom(u.board, tip).length, 0);
  u.turns.p1 = HOME_LIMIT - 1;
  u = game.apply(u, 'p1', mv(free, NB[free].find((n) => n >= 0 && u.board[n] === 0)), { now: 2000 });
  assert.ok(!u.out.includes('p1'));
});

test('turn cap decides on marbles in target', () => {
  const s = empty(start(2));
  s.turns.p1 = TURN_CAP - 1; s.turns.p2 = TURN_CAP;
  // p1: two marbles in target, the rest in the middle; p2: one in its target
  s.board[POINTS[0].cells[0]] = 2;
  POINTS[3].cells.slice(0, 2).forEach((i) => { s.board[i] = 1; });
  const free = [at(0, 0), at(1, 0), at(2, 0), at(-1, 0), at(-2, 0), at(0, 1), at(0, -1), at(1, 1)];
  free.forEach((i) => { s.board[i] = 1; });
  const t = game.apply(s, 'p1', mv(at(0, 1), at(0, 2)), { now: 2000 });
  assert.equal(t.phase, 'over');
  assert.equal(t.reason, 'turns');
  assert.equal(t.winner, 'p1');
});

test('timeouts: random auto move, then out after three', () => {
  let s = start(3);
  s = game.onDeadline(s, { rng: () => 0.5, now: 40000 });
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.lastMove.by, 'p1');
  assert.equal(s.turn, 'p2');
  assert.equal(s.timeouts.p1, 1);
  s.timeouts.p1 = FORFEIT_TIMEOUTS - 1;
  s.turn = 'p1';
  s = game.onDeadline(s, { rng: () => 0.1, now: 50000 });
  assert.ok(s.out.includes('p1'));
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 'p2');
  // a real move resets the counter
  let u = start(2);
  u = game.onDeadline(u, { rng: () => 0, now: 1 });
  u = game.apply(u, 'p2', mv(...game.view(u).legal[0]), { now: 2 });
  u = game.apply(u, 'p1', mv(...game.view(u).legal[0]), { now: 3 });
  assert.equal(u.timeouts.p1, 0);
});

test('a player leaving: marbles removed, play goes on; last one wins', () => {
  let s = start(3);
  s = game.removePlayer(s, 'p1', { now: 5 });
  assert.equal(s.left, 'p1');
  assert.equal(s.board.filter((v) => v === 1).length, 0);
  assert.equal(s.turn, 'p2');
  assert.equal(s.phase, 'play');
  assert.equal(game.validate(s, 'p1', mv(0, 1)), 'not-a-player');
  s = game.removePlayer(s, 'p3', { now: 6 });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p2');
  assert.equal(game.removePlayer(s, 'p2'), s);
});

test('a player with no move passes', () => {
  const s = empty(start(3));
  // p2's single marble at the top tip, boxed in by p3 marbles two deep
  const tip = POINTS[3].cells.find((i) => NB[i].filter((n) => n >= 0).length === 2);
  s.board[tip] = 2;
  const ring = new Set();
  for (const n of NB[tip]) if (n >= 0) { ring.add(n); for (const m of NB[n]) if (m >= 0 && m !== tip) ring.add(m); }
  for (const i of ring) s.board[i] = 3;
  assert.equal(allMoves(s.board, 2).length, 0);
  s.board[at(0, 0)] = 1;
  const t = game.apply(s, 'p1', mv(at(0, 0), at(0, 1)), { now: 9 });
  assert.equal(t.turn, 'p3');
  assert.deepEqual(t.passed, ['p2']);
});

test('view hides nothing secret and is a copy; determinism', () => {
  const s = start(4);
  const v = game.view(s, 'p2');
  v.board[0] = 9;
  assert.notEqual(s.board[0], 9);
  assert.deepEqual(game.view(s, null).legal, game.view(s, 'p1').legal);
  const play = (seed) => {
    let st = start(3);
    const rng = mulberry32(seed);
    for (let i = 0; i < 40 && st.phase === 'play'; i++) st = game.onDeadline({ ...st, timeouts: Object.fromEntries(st.players.map((p) => [p, 0])) }, { rng, now: i });
    return JSON.stringify(st);
  };
  assert.equal(play(5), play(5));
});

test('bots play legal moves at every level and are fast', () => {
  for (const n of [2, 3, 6]) {
    for (const lv of ['easy', 'medium', 'hard']) {
      let s = start(n);
      const rng = mulberry32(n * 10 + lv.length);
      let worst = 0;
      for (let i = 0; i < 60 && s.phase === 'play'; i++) {
        const v = game.view(s, s.turn);
        const t0 = performance.now();
        const out = botMove(v, s.turn, lv, rng);
        worst = Math.max(worst, performance.now() - t0);
        assert.ok(out && out.thinkMs >= 400 && out.thinkMs <= 2500);
        assert.equal(game.validate(s, s.turn, out.move), null);
        s = game.apply(s, s.turn, out.move, { now: i });
      }
      assert.ok(worst < 100, `${lv} ${n}p worst ${worst.toFixed(1)} ms`);
    }
  }
  assert.equal(botMove(game.view(start(), 'p2'), 'p2', 'hard', Math.random), null);
});

test('hard bot beats easy and random in two-player races', () => {
  const winsOf = (opp, games) => {
    let w = 0;
    const rng = mulberry32(42);
    for (let g = 0; g < games; g++) {
      const hardId = g % 2 ? 'p2' : 'p1';
      let s = start(2);
      for (let i = 0; i < 600 && s.phase === 'play'; i++) {
        const lv = s.turn === hardId ? 'hard' : opp;
        let move;
        if (lv === 'random') { const l = game.view(s).legal; move = mv(...l[Math.floor(rng() * l.length)]); } else move = botMove(game.view(s, s.turn), s.turn, lv, rng).move;
        s = game.apply(s, s.turn, move, { now: i });
      }
      if (s.winner === hardId) w++;
    }
    return w;
  };
  assert.ok(winsOf('random', 10) >= 10);
  assert.ok(winsOf('easy', 10) >= 9);
});

test('policy is small and well formed', () => {
  const raw = fs.readFileSync(new URL('./policy.json', import.meta.url), 'utf8');
  assert.ok(raw.length < 60000);
  const p = JSON.parse(raw);
  assert.equal(p.w.length, 6);
  assert.ok(p.w.every(Number.isFinite));
  assert.ok(Number.isFinite(evaluate(POINTS[0].cells, 0)));
});
