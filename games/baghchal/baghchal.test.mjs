import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { GEO, GOAT, TIGER, legalActions, QUIET_LIMIT, FORFEIT_TIMEOUTS } from './index.js';
import { botMove } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// A goats, B tigers unless side says otherwise
const start = (o = {}) => game.setup({ players: [A, B], options: { side: 'goats', ...o }, rng: mulberry32(1), now: 1000 });
const place = (to) => ({ type: 'place', to });
const move = (from, to) => ({ type: 'move', from, to });
const play = (s, id, m, now = 2000) => {
  const e = game.validate(s, id, m);
  assert.equal(e, null, `${JSON.stringify(m)}: ${e}`);
  return game.apply(s, id, m, { now });
};
// A movement-phase position on the 5x5 board: pieces { point: 1 goat | 2 tiger }
const withBoard = (pieces, turn = A, hand = 0, o = {}) => {
  const s = start(o);
  s.board = Array(GEO[s.options.variant].n).fill(0);
  for (const [p, v] of Object.entries(pieces)) s.board[+p] = v;
  s.hand = hand;
  s.turn = turn;
  s.history = {};
  return s;
};

test('geometry: 5x5 with diagonals on even points, triangle of 23 points', () => {
  const g = GEO.baghchal;
  assert.equal(g.n, 25);
  assert.deepEqual(g.adj[12].length, 8); // centre
  assert.deepEqual(g.adj[1], [0, 2, 6]); // odd point: no diagonals
  assert.deepEqual(g.adj[0], [1, 5, 6]);
  for (let a = 0; a < 25; a++) for (const b of g.adj[a]) assert.ok(g.adj[b].includes(a));
  const t = GEO.aadu;
  assert.equal(t.n, 23);
  assert.equal(t.tigers.length, 3);
  assert.equal(t.goats, 15);
  for (let a = 0; a < 23; a++) for (const b of t.adj[a]) assert.ok(t.adj[b].includes(a));
  // jumps follow straight lines: from the apex over the first row to the second
  assert.ok(t.jumps[0].some(([o, to]) => o === 1 && to === 6));
});

test('setup, sides and options', () => {
  const s = start();
  assert.equal(s.goats, A); assert.equal(s.tigers, B);
  assert.equal(s.turn, A, 'goats move first');
  assert.equal(s.hand, 20);
  assert.deepEqual([0, 4, 20, 24].map((i) => s.board[i]), [TIGER, TIGER, TIGER, TIGER]);
  assert.equal(game.setup({ players: [A, B], options: { side: 'tigers' } }).tigers, A);
  const r1 = game.setup({ players: [A, B], options: {}, rng: () => 0.1 });
  const r2 = game.setup({ players: [A, B], options: {}, rng: () => 0.9 });
  assert.notEqual(r1.goats, r2.goats, 'random side follows rng');
  assert.throws(() => start({ captures: 4 }));
  assert.throws(() => start({ variant: 'x' }));
  assert.throws(() => game.setup({ players: [A, A] }));
  const a = start({ variant: 'aadu' });
  assert.equal(a.hand, 15);
  assert.equal(a.board.filter((v) => v === TIGER).length, 3);
  assert.equal(game.deadline(s), 31000);
});

test('validation rejects malformed, out-of-turn and illegal moves', () => {
  const s = start();
  assert.equal(game.validate(s, B, move(0, 1)), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', place(2)), 'not-a-player');
  for (const bad of [null, 1, 'x', [], {}, { type: 'place' }, { type: 'place', to: 25 }, { type: 'place', to: -1 }, { type: 'place', to: 1.5 }, { type: 'place', to: '3' }, { type: 'place', to: 3, x: 1 }, { type: 'jump', to: 3 }]) {
    assert.notEqual(game.validate(s, A, bad), null, JSON.stringify(bad));
  }
  assert.equal(game.validate(s, A, place(0)), 'point-taken');
  assert.equal(game.validate(s, A, move(2, 3)), 'must-place');
  const t = play(s, A, place(2));
  assert.equal(s.board[2], 0, 'apply does not mutate');
  assert.equal(game.validate(t, B, place(5)), 'tigers-cannot-place');
  assert.equal(game.validate(t, B, move(2, 3)), 'not-your-piece');
  assert.equal(game.validate(t, B, move(0, 10)), 'nothing-to-jump');
  assert.equal(game.validate(t, B, move(0, 7)), 'not-adjacent');
  assert.equal(game.validate(t, B, move(0, 6)), null, 'diagonal from an even point');
  const u = withBoard({ 1: TIGER }, B);
  assert.equal(game.validate(u, B, move(1, 7)), 'not-adjacent', 'no diagonal from an odd point');
});

test('tigers capture by jumping along a line; goats placed then moved', () => {
  let s = withBoard({ 0: TIGER, 1: GOAT, 6: GOAT }, B, 5);
  const v = game.view(s, B);
  assert.deepEqual(v.threats, [1, 6]);
  s = play(s, B, move(0, 2));
  assert.equal(s.board[1], 0); assert.equal(s.board[2], TIGER); assert.equal(s.captured, 1);
  assert.equal(s.lastMove.over, 1);
  assert.equal(game.view(s, A).stage, 'place');
  // diagonal jump
  let t = withBoard({ 0: TIGER, 6: GOAT, 24: TIGER }, B, 2);
  t = play(t, B, move(0, 12));
  assert.equal(t.board[6], 0);
  // goats must place while in hand, then move one step
  const m = withBoard({ 0: TIGER, 3: GOAT, 24: TIGER }, A, 0);
  assert.equal(game.validate(m, A, place(9)), 'no-goats-in-hand');
  assert.equal(game.validate(m, A, move(3, 9)), 'not-adjacent', 'odd point, no diagonal');
  assert.equal(game.validate(m, A, move(3, 8)), null);
  assert.equal(game.validate(m, A, move(3, 13)), 'not-adjacent');
});

test('win conditions: capture target, trapped tigers, stuck goats', () => {
  // 5th capture wins for the tigers
  let s = withBoard({ 0: TIGER, 1: GOAT, 20: TIGER, 24: TIGER, 4: TIGER, 12: GOAT }, B, 3);
  s.captured = 4;
  s = play(s, B, move(0, 2));
  assert.equal(s.phase, 'over'); assert.equal(s.winner, B); assert.equal(s.reason, 'captures');
  assert.deepEqual(game.result(s).winners, [B]);
  // capture target 3 option
  let s3 = withBoard({ 0: TIGER, 1: GOAT, 12: GOAT }, B, 3, { captures: 3 });
  s3.captured = 2;
  s3 = play(s3, B, move(0, 2));
  assert.equal(s3.winner, B);
  // goats trap the last tiger: tiger in corner 0, goats on 1, 5, 6 backed by 2, 10, 12
  let g = withBoard({ 0: TIGER, 1: GOAT, 5: GOAT, 2: GOAT, 10: GOAT, 12: GOAT, 7: GOAT }, A, 0);
  g = play(g, A, move(7, 6));
  assert.equal(g.phase, 'over'); assert.equal(g.winner, A); assert.equal(g.reason, 'blocked');
  assert.deepEqual(game.result(g).scores, { [A]: 1, [B]: 0 });
  // goats with no move lose
  const goatsStuck = legalActions({ v: 'baghchal', b: [GOAT, TIGER, 0, 0, 0, TIGER, TIGER, ...Array(18).fill(0)], hand: 0, cap: 0, side: GOAT, target: 5 });
  assert.equal(goatsStuck.length, 0);
});

test('draws: repetition and the quiet limit', () => {
  let s = withBoard({ 0: TIGER, 24: GOAT, 4: GOAT }, B, 0);
  const seq = [[B, move(0, 1)], [A, move(24, 23)], [B, move(1, 0)], [A, move(23, 24)]];
  for (let k = 0; k < 3 && s.phase === 'play'; k++) for (const [id, m] of seq) if (s.phase === 'play') s = play(s, id, m);
  assert.equal(s.phase, 'over'); assert.equal(s.draw, true); assert.equal(s.reason, 'repetition');
  assert.equal(game.result(s).winners.length, 0);
  let q = withBoard({ 0: TIGER, 24: GOAT, 4: GOAT }, B, 0);
  q.quiet = QUIET_LIMIT - 1;
  q = play(q, B, move(0, 5));
  assert.equal(q.reason, 'quiet');
});

test('timeouts play a random move and three in a row forfeit', () => {
  let s = start();
  s = game.onDeadline(s, { rng: () => 0.5, now: 40000 });
  assert.equal(s.hand, 19); assert.equal(s.turn, B);
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.deadline, 70000);
  s = game.onDeadline(s, { rng: () => 0, now: 80000 });
  s = game.onDeadline(s, { rng: () => 0, now: 90000 });
  s = game.onDeadline(s, { rng: () => 0, now: 100000 });
  assert.equal(s.phase, 'play');
  s = game.onDeadline(s, { rng: () => 0, now: 120000 });
  assert.equal(s.phase, 'over'); assert.equal(s.reason, 'timeout'); assert.equal(s.winner, B);
  // a real move resets the count
  let t = start();
  t = game.onDeadline(t, { rng: () => 0 });
  t = play(t, B, game.view(t, B).legal[0]);
  assert.equal(t.timeouts[A], 1);
  t = play(t, A, game.view(t, A).legal[0]);
  assert.equal(t.timeouts[A], 0);
});

test('a player leaving ends the game for the other', () => {
  const s = game.removePlayer(start(), A);
  assert.equal(s.winner, B); assert.equal(s.reason, 'left'); assert.equal(s.left, A);
  assert.equal(game.removePlayer(s, B), s);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, B, move(0, 1)), 'game-over');
});

test('random play always ends, on both boards, and is deterministic', () => {
  const runGame = (seed, variant) => {
    let s = start({ variant });
    const rng = mulberry32(seed);
    for (let i = 0; i < 3000 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      assert.ok(v.legal.length > 0);
      s = game.apply(s, s.turn, v.legal[Math.floor(rng() * v.legal.length)], { now: i });
    }
    return s;
  };
  for (let seed = 1; seed <= 30; seed++) {
    const s = runGame(seed, seed % 2 ? 'baghchal' : 'aadu');
    assert.equal(s.phase, 'over', `seed ${seed}`);
    assert.ok(game.result(s));
  }
  assert.deepEqual(runGame(7, 'baghchal'), runGame(7, 'baghchal'));
});

test('bot: legal at every level from its own view, fast', () => {
  for (const variant of ['baghchal', 'aadu']) for (const lv of ['easy', 'medium', 'hard']) {
    let s = start({ variant });
    const rng = mulberry32(3);
    for (let i = 0; i < 120 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      const t0 = performance.now();
      const r = botMove(v, s.turn, lv, rng);
      const ms = performance.now() - t0;
      assert.ok(ms < 400, `${lv} took ${ms}`);
      assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
      assert.equal(game.validate(s, s.turn, r.move), null);
      s = game.apply(s, s.turn, r.move, { now: i });
    }
  }
  assert.equal(botMove(game.view(start(), A), B, 'hard'), null);
  assert.equal(botMove(null, A), null);
});

test('hard tiger takes a free goat; hard goat avoids giving one', () => {
  const s = withBoard({ 0: TIGER, 1: GOAT, 4: TIGER, 20: TIGER, 24: TIGER }, B, 10);
  const r = botMove(game.view(s, B), B, 'hard', mulberry32(1));
  assert.deepEqual(r.move, move(0, 2));
  const g = withBoard({ 0: TIGER, 4: TIGER, 20: TIGER, 24: TIGER }, A, 20);
  for (let k = 0; k < 4; k++) {
    const m = botMove(game.view(g, A), A, 'hard', mulberry32(k)).move;
    const after = game.apply(g, A, m);
    assert.equal(game.view(after, B).threats.length, 0, `goat placed on ${m.to} can be taken`);
  }
});

test('hard beats easy and random as either side', () => {
  const rng = mulberry32(77);
  let pts = 0, games = 0, rnd = 0, rg = 0;
  for (let g = 0; g < 12; g++) {
    for (const opp of ['easy', 'random']) {
      let s = start({ side: g % 2 ? 'goats' : 'tigers', variant: g % 3 === 2 ? 'aadu' : 'baghchal' });
      const hard = A;
      for (let i = 0; i < 400 && s.phase === 'play'; i++) {
        const v = game.view(s, s.turn);
        let m;
        if (s.turn === hard) m = botMove(v, s.turn, 'hard', rng).move;
        else if (opp === 'easy') m = botMove(v, s.turn, 'easy', rng).move;
        else m = v.legal[Math.floor(rng() * v.legal.length)];
        s = game.apply(s, s.turn, m, { now: i });
      }
      const p = s.winner === hard ? 1 : s.winner ? 0 : 0.5;
      if (opp === 'easy') { pts += p; games++; } else { rnd += p; rg++; }
    }
  }
  assert.ok(pts / games >= 0.75, `hard vs easy ${pts}/${games}`);
  assert.ok(rnd / rg >= 0.85, `hard vs random ${rnd}/${rg}`);
});

test('policy.json is small and well formed', () => {
  const url = new URL('./policy.json', import.meta.url);
  assert.ok(fs.statSync(url).size < 60000);
  const p = JSON.parse(fs.readFileSync(url, 'utf8'));
  assert.equal(p.w.length, 8);
  assert.ok(p.w.every(Number.isFinite));
});

test('view is a copy and carries no extra state', () => {
  const s = start();
  const v = game.view(s, A);
  v.board[2] = 1;
  assert.equal(s.board[2], 0);
  assert.equal(v.goats, A);
  assert.equal(v.legal.length, 21);
  assert.deepEqual(game.view(s, null).board, game.view(s, B).board);
});

test('quiet limit and forfeit constants', () => {
  assert.equal(FORFEIT_TIMEOUTS, 3);
  assert.ok(QUIET_LIMIT >= 50);
});
