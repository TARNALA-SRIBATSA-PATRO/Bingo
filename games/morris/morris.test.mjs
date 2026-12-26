import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { ADJ, MILLS, POINTS, removable, legalActions, playAction, QUIET_LIMIT, FORFEIT_TIMEOUTS } from './index.js';
import { botMove, posFromView, chooseAction, search } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const start = (o = {}) => game.setup({ players: [A, B], options: o, rng: mulberry32(1), now: 1000 });
const place = (to) => ({ type: 'place', to });
const move = (from, to) => ({ type: 'move', from, to });
const remove = (at) => ({ type: 'remove', at });
// A moving-phase position: pieces { point: 1|2 }, hands empty.
const withBoard = (pieces, turn = A, o = {}) => {
  const s = start(o);
  s.board = Array(24).fill(0);
  for (const [p, v] of Object.entries(pieces)) s.board[+p] = v;
  s.hand = [0, 0];
  s.turn = turn;
  s.history = {};
  return s;
};
const play = (s, id, m, now = 2000) => {
  const e = game.validate(s, id, m);
  assert.equal(e, null, `${JSON.stringify(m)}: ${e}`);
  return game.apply(s, id, m, { now });
};

test('geometry: 24 points, 16 mills, symmetric adjacency on lattice lines', () => {
  assert.equal(POINTS.length, 24);
  assert.equal(MILLS.length, 16);
  assert.equal(new Set(POINTS.map((p) => p.join())).size, 24);
  let edges = 0;
  for (let a = 0; a < 24; a++) for (const b of ADJ[a]) {
    assert.ok(ADJ[b].includes(a));
    const [r1, c1] = POINTS[a], [r2, c2] = POINTS[b];
    assert.ok(r1 === r2 || c1 === c2, 'neighbours share a row or a column');
    edges++;
  }
  assert.equal(edges / 2, 32);
  for (const m of MILLS) { const [a, b, c] = m.map((p) => POINTS[p]); assert.ok((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])); }
});

test('setup and options', () => {
  const s = start();
  assert.deepEqual(s.hand, [9, 9]);
  assert.equal(s.options.flying, true); assert.equal(s.options.turnTime, 30);
  assert.equal(game.deadline(s), 31000);
  assert.deepEqual(game.actors(s), [A]);
  assert.throws(() => start({ turnTime: 45 }));
  assert.throws(() => start({ flying: 'yes' }));
  assert.throws(() => game.setup({ players: [A, A], options: {} }));
  assert.throws(() => game.setup({ players: [A], options: {} }));
  assert.equal(start({ flying: false, turnTime: 60 }).options.flying, false);
  assert.equal(game.view(start(), A).legal.length, 24);
});

test('validation rejects malformed and out-of-turn moves', () => {
  const s = start();
  assert.equal(game.validate(s, B, place(0)), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', place(0)), 'not-a-player');
  for (const bad of [null, 5, 'x', [], {}, { type: 'place' }, { type: 'place', to: 24 }, { type: 'place', to: -1 }, { type: 'place', to: 1.5 }, { type: 'place', to: '3' }, { type: 'place', to: 3, x: 1 }, { type: 'jump', to: 3 }, { type: 'move', from: 0 }, { type: 'constructor', to: 3 }, { type: 'toString' }, { type: 7, to: 3 }]) {
    assert.notEqual(game.validate(s, A, bad), null, JSON.stringify(bad));
  }
  assert.equal(game.validate(s, A, move(0, 1)), 'must-place');
  assert.equal(game.validate(s, A, remove(0)), 'no-mill');
  const t = play(s, A, place(0));
  assert.equal(game.validate(t, B, place(0)), 'point-taken');
  assert.throws(() => game.apply(t, A, place(1)), /not-your-turn/);
  assert.equal(t.board[0], 1); assert.equal(s.board[0], 0, 'apply does not mutate');
});

test('placing a mill earns a removal; pieces in mills are protected', () => {
  let s = start();
  // A: 0, 1 ; B: 9, 10, 11 forms a mill on B's third piece? B goes second: build so A mills first.
  s = play(s, A, place(0)); s = play(s, B, place(9));
  s = play(s, A, place(1)); s = play(s, B, place(10));
  s = play(s, A, place(2)); // mill 0-1-2
  assert.equal(s.pending, 'remove');
  assert.equal(s.turn, A);
  assert.deepEqual(s.lastMove.mills, [[0, 1, 2]]);
  assert.equal(game.validate(s, A, place(5)), 'must-remove');
  assert.equal(game.validate(s, A, remove(0)), 'not-their-piece');
  assert.equal(game.validate(s, A, remove(3)), 'not-their-piece');
  s = play(s, A, remove(9));
  assert.equal(s.board[9], 0); assert.equal(s.turn, B); assert.equal(s.pending, null);
  assert.equal(s.captured[A], 1);
  // B forms a mill, all A pieces are in a mill => any may be taken
  const t = withBoard({ 0: 1, 1: 1, 2: 1, 9: 2, 10: 2, 18: 2, 21: 2 }, B);
  assert.deepEqual(removable(t.board, 2), [0, 1, 2]);
  const u = withBoard({ 0: 1, 1: 1, 2: 1, 5: 1, 9: 2, 10: 2, 15: 2 }, B);
  assert.deepEqual(removable(u.board, 2), [5]);
  const v = play(u, B, move(15, 11));
  assert.equal(v.pending, 'remove');
  assert.equal(game.validate(v, B, remove(0)), 'in-mill');
  assert.equal(game.validate(v, B, remove(5)), null);
});

test('moving: adjacent only, flying with three pieces, flying off', () => {
  const s = withBoard({ 0: 1, 4: 1, 7: 1, 20: 1, 21: 2, 22: 2, 23: 2, 13: 2 });
  assert.equal(game.validate(s, A, move(0, 1)), null);
  assert.equal(game.validate(s, A, move(0, 2)), 'not-adjacent');
  assert.equal(game.validate(s, A, move(21, 9)), 'not-your-piece');
  assert.equal(game.validate(s, A, move(0, 4)), 'point-taken');
  assert.equal(game.validate(s, A, place(5)), 'no-pieces-in-hand');
  const f = withBoard({ 0: 1, 4: 1, 7: 1, 21: 2, 22: 2, 23: 2, 13: 2 });
  assert.equal(game.validate(f, A, move(0, 14)), null);
  assert.equal(game.view(f, A).stage, 'fly');
  const t = play(f, A, move(0, 14));
  assert.equal(t.lastMove.fly, true);
  const nf = withBoard({ 0: 1, 4: 1, 7: 1, 21: 2, 22: 2, 23: 2, 13: 2 }, A, { flying: false });
  assert.equal(game.validate(nf, A, move(0, 14)), 'not-adjacent');
  assert.equal(game.view(nf, A).stage, 'move');
});

test('win by reducing to two pieces, and by blocking', () => {
  // A has 3, B closes a mill and takes one => A has 2 => B wins
  const s = withBoard({ 0: 1, 4: 1, 7: 1, 9: 2, 10: 2, 15: 2, 23: 2 }, B);
  let t = play(s, B, move(15, 11));
  t = play(t, B, remove(0));
  assert.equal(t.phase, 'over'); assert.equal(t.winner, B); assert.equal(t.reason, 'pieces');
  assert.deepEqual(game.result(t), { winners: [B], draw: false, scores: { [A]: 2, [B]: 4 } });
  assert.deepEqual(game.actors(t), []);
  assert.equal(game.deadline(t), null);
  assert.equal(game.validate(t, A, move(4, 1)), 'game-over');
  // A blocks B completely: B's four corner pieces have no empty neighbour after A moves 19 -> 22
  const b = withBoard({ 0: 2, 2: 2, 21: 2, 23: 2, 1: 1, 9: 1, 14: 1, 19: 1 }, A);
  const r = play(b, A, move(19, 22));
  assert.equal(r.phase, 'over'); assert.equal(r.winner, A); assert.equal(r.reason, 'blocked');
});

test('draw by repetition and by fifty quiet moves', () => {
  let s = withBoard({ 0: 1, 4: 1, 6: 1, 14: 1, 21: 2, 19: 2, 17: 2, 13: 2 });
  const cycle = [[A, move(0, 1)], [B, move(21, 9)], [A, move(1, 0)], [B, move(9, 21)]];
  let n = 0;
  while (s.phase === 'play' && n < 20) { const [id, m] = cycle[n % 4]; s = play(s, id, m); n++; }
  assert.equal(s.phase, 'over'); assert.equal(s.draw, true); assert.equal(s.reason, 'repetition');
  assert.deepEqual(game.result(s).winners, []);
  const q = withBoard({ 0: 1, 4: 1, 6: 1, 14: 1, 21: 2, 19: 2, 17: 2, 13: 2 });
  q.quiet = QUIET_LIMIT - 1;
  const r = play(q, A, move(0, 1));
  assert.equal(r.reason, 'quiet'); assert.equal(r.draw, true);
});

test('timeouts play a random action (with its removal) and three in a row forfeit', () => {
  let s = start();
  s = game.onDeadline(s, { rng: () => 0, now: 5000 });
  assert.equal(s.board[0], 1); assert.equal(s.lastMove.auto, true); assert.equal(s.turn, B);
  assert.equal(s.timeouts[A], 1); assert.equal(s.deadline, 35000);
  // auto move that closes a mill also removes
  const m = withBoard({ 0: 1, 1: 1, 3: 1, 9: 2, 10: 2, 23: 2, 22: 2 });
  m.board = m.board.map((v, i) => (i === 3 ? 0 : v)); m.board[4] = 0; m.board[14] = 1; // A: 0,1,14 ; 14->2 closes
  const r = game.onDeadline(m, { rng: () => 0.999, now: 1 });
  assert.equal(r.turn === B || r.phase === 'over', true);
  assert.equal(r.pending, null);
  // forfeit
  let f = start();
  f.timeouts[A] = FORFEIT_TIMEOUTS - 1;
  f = game.onDeadline(f, { rng: () => 0, now: 1 });
  assert.equal(f.phase, 'over'); assert.equal(f.winner, B); assert.equal(f.reason, 'timeout');
  // a real move resets the count
  let g = start(); g.timeouts[A] = 2; g = play(g, A, place(3)); assert.equal(g.timeouts[A], 0);
  assert.equal(game.onDeadline(f, { now: 1 }), f);
});

test('a player leaving ends the game for the other', () => {
  const s = start();
  const t = game.removePlayer(s, B);
  assert.equal(t.phase, 'over'); assert.equal(t.winner, A); assert.equal(t.left, B); assert.equal(t.reason, 'left');
  assert.equal(game.removePlayer(t, A), t);
  assert.equal(game.removePlayer(s, 'eve'), s);
});

test('view is complete, public and the same for both players; state is plain JSON', () => {
  let s = start();
  s = play(s, A, place(4));
  const va = game.view(s, A), vb = game.view(s, B), vs = game.view(s, null);
  assert.deepEqual(va, vb); assert.deepEqual(va, vs);
  assert.equal(va.hand[A], 8); assert.equal(va.hand[B], 9);
  assert.equal(va.stage, 'place');
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  va.board[0] = 2; assert.equal(s.board[0], 0, 'view is a copy');
});

test('deterministic: same seed and moves give the same game', () => {
  const run = () => {
    let s = start();
    const rng = mulberry32(9);
    for (let i = 0; i < 400 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      const m = v.legal[Math.floor(rng() * v.legal.length)];
      s = game.apply(s, s.turn, m, { now: 1000 + i });
    }
    return s;
  };
  assert.deepEqual(run(), run());
});

test('random games always end legally (engine consistent with validate)', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = start({ flying: seed % 2 === 0 });
    const rng = mulberry32(seed);
    let i = 0;
    for (; i < 2000 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      assert.ok(v.legal.length > 0);
      for (const m of v.legal.slice(0, 6)) assert.equal(game.validate(s, s.turn, m), null);
      s = game.apply(s, s.turn, v.legal[Math.floor(rng() * v.legal.length)], { now: i });
    }
    assert.equal(s.phase, 'over', `seed ${seed} ended`);
    assert.ok(game.result(s));
  }
});

test('bot: legal moves at every level, only from its own view, fast', () => {
  for (const lv of ['easy', 'medium', 'hard']) {
    let s = start();
    const rng = mulberry32(3);
    for (let i = 0; i < 300 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      // Best of three timings so a scheduler stall on a busy machine is not counted as bot time.
      let ms = Infinity, r;
      for (let k = 0; k < 3 && ms >= 100; k++) {
        const t0 = performance.now();
        r = botMove(v, s.turn, lv, rng);
        ms = Math.min(ms, performance.now() - t0);
      }
      assert.ok(ms < 100, `${lv} took ${ms}`);
      assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
      assert.equal(game.validate(s, s.turn, r.move), null);
      s = game.apply(s, s.turn, r.move, { now: i });
    }
  }
  assert.equal(botMove(game.view(start(), A), B, 'hard'), null, 'not its turn');
  assert.equal(botMove(null, A), null);
});

test('bot takes a mill when it can and blocks a threat', () => {
  // A to move: 0,1 placed, 2 empty => place 2
  const s = withBoard({ 0: 1, 1: 1, 21: 2, 22: 2 });
  s.hand = [3, 3];
  const r = botMove(game.view(s, A), A, 'hard', mulberry32(1));
  assert.deepEqual(r.move, place(2));
  // B threatens 21-22-23 and A has no mill of its own
  const t = withBoard({ 4: 1, 13: 1, 21: 2, 22: 2 });
  t.hand = [3, 3];
  const r2 = botMove(game.view(t, A), A, 'hard', mulberry32(1));
  assert.deepEqual(r2.move, place(23));
});

test('policy.json is small and well formed', () => {
  const url = new URL('./policy.json', import.meta.url);
  assert.ok(fs.statSync(url).size < 60000);
  const p = JSON.parse(fs.readFileSync(url, 'utf8'));
  assert.equal(p.w.length, 8);
  assert.ok(p.w.every(Number.isFinite));
});

test('hard beats easy and random clearly', () => {
  const rng = mulberry32(77);
  let hardPts = 0, games = 0, rndPts = 0;
  for (let g = 0; g < 16; g++) {
    for (const opp of ['easy', 'random']) {
      let s = start();
      const hard = g % 2 ? A : B;
      for (let i = 0; i < 400 && s.phase === 'play'; i++) {
        const v = game.view(s, s.turn);
        let m;
        if (s.turn === hard) m = botMove(v, s.turn, 'hard', rng).move;
        else if (opp === 'easy') m = botMove(v, s.turn, 'easy', rng).move;
        else m = v.legal[Math.floor(rng() * v.legal.length)];
        s = game.apply(s, s.turn, m, { now: i });
      }
      const pts = s.winner === hard ? 1 : s.draw || s.phase === 'play' ? 0.5 : 0;
      if (opp === 'easy') { hardPts += pts; games++; } else rndPts += pts;
    }
  }
  assert.ok(hardPts / games >= 0.75, `hard vs easy ${hardPts}/${games}`);
  assert.ok(rndPts / 16 >= 0.9, `hard vs random ${rndPts}/16`);
});

test('engine helpers agree with the room rules', () => {
  const pos = { b: Array(24).fill(0), hand: [0, 9, 9], side: 1, pending: false, flying: true };
  assert.equal(legalActions(pos).length, 24);
  const p2 = playAction(pos, 0);
  assert.equal(p2.side, 2); assert.equal(p2.hand[1], 8);
  const s = withBoard({ 0: 1, 1: 1, 2: 1 }, A);
  const v = game.view(s, A);
  const pos3 = posFromView(v, A);
  assert.equal(pos3.side, 1);
  assert.ok(chooseAction(pos3, 'hard', mulberry32(1)) >= 24);
  assert.ok(search(pos3, 2, 500));
});
