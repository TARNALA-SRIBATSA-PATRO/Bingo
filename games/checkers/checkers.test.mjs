import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { genMoves, initialBoard, applyToBoard, QUIET_LIMIT } from './index.js';
import { botMove, search, DEFAULT_W } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const start = (o = {}) => game.setup({ players: [A, B], options: o, rng: mulberry32(1), now: 1000 });
const sq = (r, c) => r * 8 + c;
const withBoard = (pieces, turn = A, o = {}) => {
  const s = start(o);
  s.board = Array(64).fill(0);
  for (const [r, c, v] of pieces) s.board[sq(r, c)] = v;
  s.turn = turn; s.history = {};
  return s;
};
const mv = (...p) => ({ type: 'move', path: p });

test('setup, options, initial position', () => {
  const s = start();
  assert.equal(s.board.filter((v) => v === 1).length, 12);
  assert.equal(s.board.filter((v) => v === -1).length, 12);
  assert.equal(s.options.forced, true); assert.equal(s.options.turnTime, 30);
  assert.equal(game.deadline(s), 31000);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(genMoves(s.board, 1).length, 7);
  assert.throws(() => start({ turnTime: 45 })); assert.throws(() => start({ forced: 'yes' }));
  assert.throws(() => game.setup({ players: [A, A], options: {} }));
  assert.equal(start({ forced: false, turnTime: 60 }).options.forced, false);
});

test('mandatory capture, optional when forced is off', () => {
  const pieces = [[5, 2, 1], [4, 3, -1], [7, 6, 1], [0, 1, -1]];
  const s = withBoard(pieces);
  assert.equal(game.validate(s, A, mv(sq(7, 6), sq(6, 7))), 'must-capture');
  assert.equal(game.validate(s, A, mv(sq(5, 2), sq(3, 4))), null);
  const f = withBoard(pieces, A, { forced: false });
  assert.equal(game.validate(f, A, mv(sq(7, 6), sq(6, 7))), null);
  assert.equal(game.validate(f, A, mv(sq(5, 2), sq(3, 4))), null);
});

test('multi-jump chains must be finished, step by step', () => {
  const s = withBoard([[7, 0, 1], [6, 1, -1], [4, 3, -1], [0, 7, -1], [2, 5, -1]]);
  const full = mv(sq(7, 0), sq(5, 2), sq(3, 4), sq(1, 6));
  assert.equal(game.validate(s, A, mv(sq(7, 0), sq(5, 2))), 'finish-jump');
  assert.equal(game.validate(s, A, mv(sq(7, 0), sq(5, 2), sq(3, 4))), 'finish-jump');
  assert.equal(game.validate(s, A, full), null);
  const t = game.apply(s, A, full, { now: 2000 });
  assert.deepEqual(t.board.filter(Boolean).sort(), [-1, 1]);
  assert.equal(t.board[sq(1, 6)], 1);
});

test('men do not capture backwards, kings do; promotion ends the chain', () => {
  const m = withBoard([[4, 3, 1], [5, 4, -1], [0, 7, -1]]);
  assert.equal(genMoves(m.board, 1, true).every((x) => x.caps.length === 0), true);
  const k = withBoard([[4, 3, 2], [5, 4, -1], [0, 7, -1]]);
  assert.ok(genMoves(k.board, 1, true).some((x) => x.caps.length === 1));
  // man jumps onto the last row and becomes a king; a further backward jump is not allowed
  const p = withBoard([[2, 1, 1], [1, 2, -1], [1, 4, -1], [5, 6, -1]]);
  const t = game.apply(p, A, mv(sq(2, 1), sq(0, 3)), { now: 1 });
  assert.equal(t.board[sq(0, 3)], 2);
  assert.equal(t.board[sq(1, 4)], -1);
});

test('win with no moves or no pieces', () => {
  let s = withBoard([[2, 1, 1], [1, 2, -1]]);
  s = game.apply(s, A, mv(sq(2, 1), sq(0, 3)), { now: 5 });
  assert.equal(s.phase, 'over'); assert.equal(s.winner, A); assert.equal(s.reason, 'no-pieces');
  assert.deepEqual(game.result(s).winners, [A]);
  let b = withBoard([[4, 1, 1], [0, 7, -1], [0, 5, -1]]);
  b.board[sq(0, 7)] = -1;
  const blocked = withBoard([[3, 2, 1], [0, 7, -1], [1, 6, 1], [2, 5, 1]], A);
  const r = game.apply(blocked, A, mv(sq(3, 2), sq(2, 1)), { now: 1 });
  assert.equal(game.validate(r, B, mv(0, 1)) !== null, true);
});

test('draw by 40 moves quiet and by threefold repetition', () => {
  let s = withBoard([[7, 0, 2], [0, 7, -2]]);
  s.quiet = QUIET_LIMIT - 1;
  s = game.apply(s, A, mv(sq(7, 0), sq(6, 1)), { now: 1 });
  assert.equal(s.phase, 'over'); assert.equal(s.draw, true); assert.equal(s.reason, 'quiet');
  let r = withBoard([[7, 0, 2], [0, 7, -2]]);
  r.history = { [JSON.stringify(0)]: 0 };
  const cyc = [mv(sq(7, 0), sq(6, 1)), mv(sq(0, 7), sq(1, 6)), mv(sq(6, 1), sq(7, 0)), mv(sq(1, 6), sq(0, 7))];
  r = game.setup({ players: [A, B], now: 0 });
  r.board = Array(64).fill(0); r.board[sq(7, 0)] = 2; r.board[sq(0, 7)] = -2; r.history = {};
  for (let i = 0; i < 12 && r.phase === 'play'; i++) r = game.apply(r, r.turn, cyc[i % 4], { now: i });
  assert.equal(r.draw, true); assert.equal(r.reason, 'repetition');
});

test('hostile input', () => {
  const s = start();
  const bad = [null, undefined, 5, 'x', [], {}, { type: 'move' }, { type: 'move', path: 'ab' }, { type: 'move', path: [1] }, { type: 'move', path: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
    { type: 'move', path: [1.5, 2] }, { type: 'move', path: [-1, 3] }, { type: 'move', path: [40, 99] }, { type: 'move', path: ['40', '33'] }, { type: 'move', path: [sq(5, 0), sq(4, 1)], extra: 1 },
    { type: 'jump', path: [sq(5, 0), sq(4, 1)] }, { type: 'move', path: [sq(2, 1), sq(3, 0)] }, { type: 'move', path: [sq(5, 0), sq(3, 2)] }, { type: 'move', path: [sq(5, 0), sq(5, 0)] }];
  for (const m of bad) assert.notEqual(game.validate(s, A, m), null, JSON.stringify(m));
  assert.equal(game.validate(s, B, mv(sq(2, 1), sq(3, 0))), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', mv(sq(5, 0), sq(4, 1))), 'not-a-player');
  assert.throws(() => game.apply(s, A, bad[2]));
  const o = game.removePlayer(s, B);
  assert.equal(game.validate(o, A, mv(sq(5, 0), sq(4, 1))), 'game-over');
});

test('purity and JSON round trip', () => {
  const s = start();
  const snap = JSON.stringify(s);
  const t = game.apply(s, A, mv(sq(5, 0), sq(4, 1)), { now: 5 });
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(t)), t);
  const v = game.view(t, A); const vs = JSON.stringify(v);
  game.view(t, null); assert.equal(JSON.stringify(game.view(t, A)), vs);
  assert.equal(v.turn, B);
});

test('timers, forfeit and removePlayer', () => {
  let s = start();
  assert.equal(game.deadline(s), 31000);
  s = game.onDeadline(s, { rng: mulberry32(3), now: 40000 });
  assert.equal(s.lastMove.auto, true); assert.equal(s.turn, B); assert.equal(s.deadline, 70000);
  assert.equal(s.timeouts[A], 1);
  let f = start();
  for (let i = 0; i < 6 && f.phase === 'play'; i++) f = game.onDeadline(f, { rng: mulberry32(i), now: i });
  assert.equal(f.phase, 'over'); // each player missed 3 turns eventually or one forfeits
  assert.equal(game.deadline(f), null);
  const r = game.removePlayer(start(), A);
  assert.equal(r.winner, B); assert.equal(r.left, A); assert.deepEqual(game.result(r).winners, [B]);
  assert.equal(game.removePlayer(r, B), r);
});

function playMatch(botA, botB, rng, maxPlies = 300) {
  let s = start();
  for (let i = 0; i < maxPlies && s.phase === 'play'; i++) {
    const id = s.turn;
    const diff = id === A ? botA : botB;
    const r = botMove(game.view(s, id), id, diff, rng);
    assert.equal(game.validate(s, id, r.move), null);
    s = game.apply(s, id, r.move, { now: i });
  }
  return s;
}

test('bots always play legal moves and finish games', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    const s = playMatch(d, 'easy', mulberry32(9));
    assert.equal(s.phase, 'over', d);
  }
  const v = game.view(start(), A);
  assert.equal(botMove(v, B, 'hard', mulberry32(1)), null);
  const m = botMove(v, A, 'hard', mulberry32(1));
  assert.ok(m.thinkMs >= 400 && m.thinkMs <= 2500);
});

test('bot speed on phone-class budget', () => {
  const s = playMatch('hard', 'hard', mulberry32(4), 24);
  const v = game.view(s, s.turn);
  const t = performance.now();
  for (let i = 0; i < 5; i++) botMove(v, s.turn, 'hard', mulberry32(i));
  assert.ok((performance.now() - t) / 5 < 50, `slow: ${(performance.now() - t) / 5}`);
});

test('hard beats medium over 70 percent (points, colours alternate)', () => {
  const rng = mulberry32(2024);
  let pts = 0; const N = 20;
  for (let g = 0; g < N; g++) {
    const hardIsA = g % 2 === 0;
    const s = playMatch(hardIsA ? 'hard' : 'medium', hardIsA ? 'medium' : 'hard', rng, 240);
    const hard = hardIsA ? A : B;
    pts += s.winner === hard ? 1 : s.winner ? 0 : 0.5;
  }
  console.log('hard vs medium points', pts, '/', N);
  assert.ok(pts / N > 0.7, `${pts}/${N}`);
});

test('policy is small', () => { assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000); assert.equal(DEFAULT_W.length, 7); });

test('variant option and view flags', () => {
  assert.equal(start().options.variant, 'english');
  assert.equal(start({ variant: 'russian' }).options.variant, 'russian');
  assert.throws(() => start({ variant: 'pool' }));
  const v = game.view(start({ variant: 'international' }), A);
  assert.equal(v.variant, 'international'); assert.equal(v.capture, false);
  const c = withBoard([[5, 2, 1], [4, 3, -1], [0, 1, -1]]);
  assert.equal(game.view(c, A).capture, true);
});

test('russian: men capture backwards, kings fly, crowning mid-chain carries on as a king', () => {
  // backward capture by a man
  const back = withBoard([[4, 3, 1], [5, 4, -1], [0, 7, -1]], A, { variant: 'russian' });
  assert.equal(game.validate(back, A, mv(sq(4, 3), sq(6, 5))), null);
  assert.equal(game.validate(back, A, mv(sq(4, 3), sq(3, 2))), 'must-capture');
  // flying king slides any distance
  const fly = withBoard([[7, 0, 2], [0, 1, -1]], A, { variant: 'russian' });
  assert.equal(game.validate(fly, A, mv(sq(7, 0), sq(3, 4))), null);
  assert.equal(game.validate(withBoard([[7, 0, 2], [0, 1, -1]]), A, mv(sq(7, 0), sq(3, 4))), 'illegal-move');
  // flying king captures from a distance and may land on any free square beyond
  const far = withBoard([[7, 0, 2], [4, 3, -1], [0, 1, -1]], A, { variant: 'russian' });
  const lands = genMoves(far.board, 1, true, 'russian').map((m) => m.path[1]).sort((a, b) => a - b);
  assert.deepEqual(lands, [sq(0, 7), sq(1, 6), sq(2, 5), sq(3, 4)]);
  const t = game.apply(far, A, mv(sq(7, 0), sq(2, 5)), { now: 1 });
  assert.equal(t.board[sq(4, 3)], 0); assert.equal(t.board[sq(2, 5)], 2);
  // man jumps onto the far row, is crowned, and keeps capturing as a king
  const cr = withBoard([[2, 1, 1], [1, 2, -1], [2, 5, -1], [7, 6, -1]], A, { variant: 'russian' });
  const full = genMoves(cr.board, 1, true, 'russian');
  assert.ok(full.some((m) => m.caps.length === 2 && m.path[1] === sq(0, 3)));
  const done = game.apply(cr, A, mv(sq(2, 1), sq(0, 3), sq(3, 6)), { now: 1 });
  assert.equal(done.board[sq(3, 6)], 2);
  // a piece cannot be jumped twice in one chain
  const once = genMoves([...Array(64).fill(0)].map((_, i) => (i === sq(7, 0) ? 2 : i === sq(5, 2) ? -1 : 0)), 1, true, 'russian');
  assert.ok(once.every((m) => new Set(m.caps).size === m.caps.length));
});

test('international: the longest capture must be taken, passing the far row does not crown', () => {
  // one piece can take one, another can take two: only the double is legal
  const s = withBoard([[5, 0, 1], [4, 1, -1], [7, 6, 1], [6, 5, -1], [4, 5, -1], [0, 1, -1]], A, { variant: 'international' });
  const legal = genMoves(s.board, 1, true, 'international');
  assert.ok(legal.length && legal.every((m) => m.caps.length === 2));
  assert.equal(game.validate(s, A, mv(sq(5, 0), sq(3, 2))), 'max-capture');
  const r = withBoard([[5, 0, 1], [4, 1, -1], [7, 6, 1], [6, 5, -1], [4, 5, -1], [0, 1, -1]], A, { variant: 'russian' });
  assert.equal(game.validate(r, A, mv(sq(5, 0), sq(3, 2))), null);
  // a man passes the far row in the middle of a chain: it stays a man
  const p = withBoard([[2, 1, 1], [1, 2, -1], [1, 4, -1], [7, 6, -1]], A, { variant: 'international' });
  const ch = genMoves(p.board, 1, true, 'international');
  assert.deepEqual(ch.map((m) => m.path), [[sq(2, 1), sq(0, 3), sq(2, 5)]]);
  const t = game.apply(p, A, mv(sq(2, 1), sq(0, 3), sq(2, 5)), { now: 1 });
  assert.equal(t.board[sq(2, 5)], 1);
});

test('bots play full legal games in every variant', () => {
  for (const variant of ['russian', 'international']) {
    for (const d of ['easy', 'hard']) {
      let s = start({ variant });
      const rng = mulberry32(5);
      for (let i = 0; i < 300 && s.phase === 'play'; i++) {
        const id = s.turn;
        const r = botMove(game.view(s, id), id, d, rng);
        assert.equal(game.validate(s, id, r.move), null, `${variant} ${d}`);
        s = game.apply(s, id, r.move, { now: i });
      }
      assert.equal(s.phase, 'over', `${variant} ${d}`);
    }
  }
});
