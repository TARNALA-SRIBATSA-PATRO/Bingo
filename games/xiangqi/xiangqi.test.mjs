// Xiangqi rules, move generator and bot. Run: node --test games/xiangqi/
import test from 'node:test';
import assert from 'node:assert/strict';
import game, { judgeRepetition, NO_CAPTURE_LIMIT } from './index.js';
import { fromFEN, perft, START_FEN, legalMoves, makeMove, sqName, sqFromName, mTo, repetitionKey, inCheck } from './core.js';
import { botMove, chooseMove } from './bot.js';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = 'alice', B = 'bob';
// rng 0.1 -> players[0] (alice) is Red.
const fresh = (opts = {}, now = 1000) => game.setup({ players: [A, B], options: opts, rng: () => 0.1, now });

// FEN from a map of point -> piece char ('K' red general, 'k' black general, ...).
function fenOf(map, side = 'w', half = 0) {
  const rows = [];
  for (let r = 9; r >= 0; r--) {
    let row = '', gap = 0;
    for (let f = 0; f < 9; f++) {
      const p = map['abcdefghi'[f] + r];
      if (p) { if (gap) row += gap; gap = 0; row += p; } else gap++;
    }
    if (gap) row += gap;
    rows.push(row);
  }
  return `${rows.join('/')} ${side} ${half}`;
}

function at(fen, now = 1000) {
  const s = fresh({}, now);
  s.fen = fen;
  s.reps = [{ k: repetitionKey(fromFEN(fen)), by: -1, chk: false, chs: false }];
  return s;
}

const targets = (fen, from) => legalMoves(fromFEN(fen), sqFromName(from)).map((m) => sqName(mTo(m))).sort();

function play(s, ...moves) {
  let now = s.turnStart ?? 1000;
  for (const u of moves) {
    const id = game.actors(s)[0];
    const mv = { type: 'move', from: u.slice(0, 2), to: u.slice(2, 4) };
    now += 100;
    const err = game.validate(s, id, mv);
    assert.equal(err, null, `${u}: ${err}`);
    s = game.apply(s, id, mv, { now });
  }
  return s;
}

test('perft from the start position: 44, 1920, 79666', () => {
  const pos = fromFEN(START_FEN);
  assert.equal(perft(pos, 1), 44);
  assert.equal(perft(pos, 2), 1920);
  assert.equal(perft(pos, 3), 79666);
});

test('general stays in the palace and moves one point straight', () => {
  assert.deepEqual(targets(fenOf({ f2: 'K', d9: 'k' }), 'f2'), ['e2', 'f1']);
});

test('flying general: generals may not face each other on an open file', () => {
  // e0 -> d0 would face the black general on d9.
  assert.deepEqual(targets(fenOf({ e0: 'K', d9: 'k' }), 'e0'), ['e1', 'f0']);
  // A lone piece between the generals is pinned to the file.
  const t = targets(fenOf({ e0: 'K', e9: 'k', e4: 'C' }), 'e4');
  assert.ok(t.length > 0 && t.every((sq) => sq[0] === 'e'), t.join());
});

test('advisor moves one point diagonally inside the palace', () => {
  assert.deepEqual(targets(fenOf({ e1: 'A', d0: 'K', f9: 'k' }), 'e1'), ['d2', 'f0', 'f2']);
  assert.deepEqual(targets(fenOf({ d0: 'A', e0: 'K', f9: 'k' }), 'd0'), ['e1']);
});

test('elephant: two points diagonally, blocked eye, never across the river', () => {
  assert.deepEqual(targets(fenOf({ e2: 'B', d0: 'K', f9: 'k' }), 'e2'), ['c0', 'c4', 'g0', 'g4']);
  assert.deepEqual(targets(fenOf({ e2: 'B', f3: 'N', d0: 'K', f9: 'k' }), 'e2'), ['c0', 'c4', 'g0']);
  assert.deepEqual(targets(fenOf({ c4: 'B', d0: 'K', f9: 'k' }), 'c4'), ['a2', 'e2']);
});

test('horse: hobbled by a piece next to it', () => {
  assert.deepEqual(targets(START_FEN, 'b0'), ['a2', 'c2']);
  const fen = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RN1AKABNR w 0';
  assert.deepEqual(targets(fen, 'b0'), ['a2', 'c2', 'd1']);
});

test('cannon: slides without capturing, captures over exactly one screen', () => {
  const t = targets(START_FEN, 'b2');
  assert.ok(t.includes('b9'), 'captures the horse over the black cannon');
  assert.ok(!t.includes('b7') && !t.includes('b8'));
  assert.ok(t.includes('e2') && t.includes('b6') && t.includes('b1'));
  assert.equal(t.length, 12);
});

test('soldier: forward only, sideways after the river, never back', () => {
  assert.deepEqual(targets(fenOf({ c3: 'P', d0: 'K', f9: 'k' }), 'c3'), ['c4']);
  assert.deepEqual(targets(fenOf({ c5: 'P', d0: 'K', f9: 'k' }), 'c5'), ['b5', 'c6', 'd5']);
  assert.deepEqual(targets(fenOf({ c9: 'P', d0: 'K', f9: 'k' }), 'c9'), ['b9', 'd9']);
  assert.deepEqual(targets(fenOf({ c6: 'p', d0: 'K', f9: 'k' }, 'b'), 'c6'), ['c5']);
});

test('checkmate ends the game', () => {
  let s = at(fenOf({ d0: 'K', a8: 'R', b7: 'R', e9: 'k' }));
  s = play(s, 'b7b9');
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'checkmate');
  assert.equal(s.winner, A);
  assert.deepEqual(game.result(s).winners, [A]);
});

test('stalemate is a loss for the side with no move', () => {
  let s = at(fenOf({ d0: 'K', d5: 'R', f5: 'R', a7: 'R', e9: 'k' }));
  s = play(s, 'a7a8');
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'stalemate');
  assert.equal(s.winner, A);
  assert.equal(game.result(s).draw, false);
});

test('perpetual check loses on the third repetition', () => {
  let s = at(fenOf({ d0: 'K', i8: 'R', e9: 'k' }));
  s = play(s, 'i8i9', 'e9e8', 'i9i8', 'e8e9', 'i8i9', 'e9e8', 'i9i8');
  assert.equal(s.phase, 'play');
  s = play(s, 'e8e9');
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'perpetual-check');
  assert.equal(s.winner, B);
});

test('judgeRepetition: check beats chase, both checking or neither is a draw', () => {
  const r = (k, by, chk = false, chs = false) => ({ k, by, chk, chs });
  assert.deepEqual(judgeRepetition([r('x', -1), r('a', 0, true), r('b', 1), r('x', 0, true)], A, B), { winner: B, reason: 'perpetual-check' });
  assert.deepEqual(judgeRepetition([r('x', 1), r('a', 0), r('b', 1, true), r('c', 0), r('x', 1, true)], A, B), { winner: A, reason: 'perpetual-check' });
  assert.deepEqual(judgeRepetition([r('x', 1), r('a', 0, true), r('x', 1, true)], A, B), { winner: null, reason: 'repetition' });
  assert.deepEqual(judgeRepetition([r('x', 1), r('a', 0, false, true), r('x', 1)], A, B), { winner: B, reason: 'perpetual-chase' });
  assert.deepEqual(judgeRepetition([r('x', 1), r('a', 0), r('x', 1)], A, B), { winner: null, reason: 'repetition' });
});

test('plain repetition is a draw', () => {
  let s = at(fenOf({ d0: 'K', a0: 'R', f9: 'k', i9: 'r' }));
  s = play(s, 'a0a1', 'i9i8', 'a1a0', 'i8i9', 'a0a1', 'i9i8', 'a1a0', 'i8i9');
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'repetition');
  assert.equal(game.result(s).draw, true);
});

test(`${NO_CAPTURE_LIMIT} plies without a capture is a draw`, () => {
  let s = at(fenOf({ d0: 'K', a0: 'R', f9: 'k', i9: 'r' }, 'w', NO_CAPTURE_LIMIT - 1));
  s = play(s, 'a0a1');
  assert.equal(s.reason, 'no-capture');
  assert.equal(s.draw, true);
});

test('no chariot, horse, cannon or soldier left on either side is a draw', () => {
  let s = at(fenOf({ e1: 'K', d0: 'A', e2: 'p', f9: 'k' }));
  assert.ok(inCheck(fromFEN(s.fen)));
  s = play(s, 'e1e2');
  assert.equal(s.reason, 'insufficient');
  assert.equal(s.draw, true);
});

test('setup: colours by rng, options, clocks', () => {
  const s = fresh({ time: '3+2' });
  assert.equal(s.red, A);
  assert.equal(s.clock[A], 180000);
  assert.equal(s.inc, 2000);
  const t = game.setup({ players: [A, B], options: {}, rng: () => 0.9, now: 0 });
  assert.equal(t.red, B);
  assert.equal(t.options.time, '5+3');
  assert.throws(() => fresh({ time: '99' }));
  assert.throws(() => game.setup({ players: [A], options: {}, rng: () => 0, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, rng: () => 0, now: 0 }));
});

test('clock: increment, flag on deadline, late move loses', () => {
  let s = fresh({ time: '3+2' }, 1000);
  s = game.apply(s, A, { type: 'move', from: 'h2', to: 'e2' }, { now: 6000 });
  assert.equal(s.clock[A], 180000 - 5000 + 2000);
  assert.equal(game.deadline(s), 6000 + 180000);
  assert.equal(game.onDeadline(s, { now: 7000 }), s, 'early tick changes nothing');
  const t = game.onDeadline(s, { now: 6000 + 180000 });
  assert.equal(t.reason, 'timeout');
  assert.equal(t.winner, A);
  const late = game.apply(s, B, { type: 'move', from: 'h9', to: 'g7' }, { now: 6000 + 200000 });
  assert.equal(late.reason, 'timeout');
  assert.equal(late.winner, A);
  // A flag only loses when the other side still has something that can mate.
  const u = game.onDeadline(at(fenOf({ d0: 'K', a0: 'R', f9: 'k', d9: 'a' }), 1000), { now: 1000 + 300000 });
  assert.equal(u.reason, 'timeout-insufficient');
  assert.equal(u.draw, true);
  const w = game.onDeadline(at(fenOf({ d0: 'K', f9: 'k', a9: 'r' }), 1000), { now: 1000 + 300000 });
  assert.equal(w.reason, 'timeout');
  assert.equal(w.winner, B);
});

test('resign, draw offers and leaving', () => {
  const s = fresh();
  const r = game.apply(s, B, { type: 'resign' }, { now: 1100 });
  assert.equal(r.winner, A);
  assert.equal(r.reason, 'resign');
  assert.equal(game.validate(s, A, { type: 'accept-draw' }), 'no-draw-offer');
  let d = game.apply(s, A, { type: 'offer-draw' }, { now: 1100 });
  assert.equal(game.validate(d, A, { type: 'offer-draw' }), 'draw-already-offered');
  assert.equal(game.validate(d, B, { type: 'offer-draw' }), 'draw-pending');
  const dec = game.apply(d, B, { type: 'decline-draw' }, { now: 1200 });
  assert.equal(dec.drawOffer, null);
  d = game.apply(d, B, { type: 'accept-draw' }, { now: 1200 });
  assert.equal(d.reason, 'agreement');
  assert.equal(game.result(d).draw, true);
  // A move answers (declines) a pending offer.
  let e = game.apply(s, B, { type: 'offer-draw' }, { now: 1100 });
  e = play(e, 'h2e2');
  assert.equal(e.drawOffer, null);
  assert.equal(e.drawDeclined, A);
  let f = fresh();
  for (let i = 0; i < 3; i++) { f = game.apply(f, A, { type: 'offer-draw' }, { now: 1100 }); f = game.apply(f, B, { type: 'decline-draw' }, { now: 1100 }); }
  assert.equal(game.validate(f, A, { type: 'offer-draw' }), 'too-many-offers');
  const l = game.removePlayer(s, A);
  assert.equal(l.winner, B);
  assert.equal(l.reason, 'left');
  assert.equal(game.removePlayer(l, B), l);
  assert.equal(game.validate(l, B, { type: 'resign' }), 'game-over');
  assert.deepEqual(game.actors(l), []);
});

test('validate rejects hostile input', () => {
  const s = fresh();
  const bad = [null, 5, 'x', [], {}, { type: 'fly' }, { type: 'move' }, { type: 'move', from: 'h2', to: 'e2', x: 1 },
    { type: 'move', from: 'z9', to: 'e2' }, { type: 'move', from: 'h2', to: 'e10' }, { type: 'move', from: { a: 1 }, to: 'e2' },
    { type: 'resign', extra: 1 }];
  for (const m of bad) assert.notEqual(game.validate(s, A, m), null, JSON.stringify(m));
  assert.equal(game.validate(s, B, { type: 'move', from: 'h7', to: 'e7' }), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', { type: 'resign' }), 'not-a-player');
  assert.equal(game.validate(s, A, { type: 'move', from: 'e5', to: 'e6' }), 'no-piece');
  assert.equal(game.validate(s, A, { type: 'move', from: 'h7', to: 'e7' }), 'not-your-piece');
  assert.equal(game.validate(s, A, { type: 'move', from: 'h2', to: 'h7' }), 'illegal-move');
  assert.throws(() => game.apply(s, A, { type: 'move', from: 'h2', to: 'h7' }, { now: 1100 }));
});

test('view: plain JSON, full board, legal map only while playing; apply never mutates', () => {
  const s = fresh();
  const snap = JSON.stringify(s);
  const v = game.view(s, A);
  assert.equal(v.board.length, 90);
  assert.equal(v.board[0], 'r');
  assert.equal(v.board[89], 'R');
  assert.equal(v.turn, A);
  assert.equal(Object.values(v.legal).flat().length, 44);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.deepEqual(game.view(s, null), v, 'spectators see the same');
  play(s, 'h2e2');
  assert.equal(JSON.stringify(s), snap);
  const over = game.removePlayer(s, B);
  assert.deepEqual(game.view(over, A).legal, {});
});

test('deterministic: same moves give the same state', () => {
  const line = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'b9c7'];
  assert.deepEqual(play(fresh(), ...line), play(fresh(), ...line));
});

test('bot: plays a legal move from its own view at every level', () => {
  let s = fresh();
  const rng = mulberry32(7);
  for (let i = 0; i < 12 && s.phase === 'play'; i++) {
    const id = game.actors(s)[0];
    const diff = ['easy', 'medium', 'hard'][i % 3];
    const view = JSON.parse(JSON.stringify(game.view(s, id)));
    const r = botMove(view, id, diff, rng);
    assert.ok(r && r.move, 'a move');
    assert.equal(game.validate(s, id, r.move), null, JSON.stringify(r.move));
    assert.ok(r.thinkMs >= 0);
    s = game.apply(s, id, r.move, { now: (s.turnStart ?? 1000) + 500 });
  }
  assert.equal(botMove(game.view(s, A), 'eve', 'hard', rng), null);
});

test('bot: hard compute stays under 100 ms per move', () => {
  let s = fresh();
  const rng = mulberry32(3);
  const times = [];
  for (let i = 0; i < 16 && s.phase === 'play'; i++) {
    const id = game.actors(s)[0];
    const t0 = performance.now();
    const r = botMove(game.view(s, id), id, 'hard', rng);
    times.push(performance.now() - t0);
    s = game.apply(s, id, r.move, { now: (s.turnStart ?? 1000) + 300 });
  }
  times.sort((a, b) => a - b);
  // Median under budget; the max allows for a busy machine (rerun alone if it flakes).
  assert.ok(times[times.length >> 1] < 100, `median ${times[times.length >> 1].toFixed(0)} ms`);
  assert.ok(times[times.length - 1] < 250, `max ${times[times.length - 1].toFixed(0)} ms`);
});

test('bot: hard beats random', () => {
  let wins = 0;
  const games = 4;
  for (let g = 0; g < games; g++) {
    const rng = mulberry32(100 + g);
    const pos = fromFEN(START_FEN);
    const hardSide = g % 2;
    let winner = -1;
    for (let ply = 0; ply < 200; ply++) {
      const lm = legalMoves(pos);
      if (!lm.length) { winner = pos.side ^ 1; break; }
      const m = pos.side === hardSide
        ? chooseMove(pos, 'hard', rng, { maxNodes: 15000, timeMs: Infinity }).move
        : lm[Math.floor(rng() * lm.length)];
      makeMove(pos, m);
      pos.stack.length = 0;
    }
    if (winner === hardSide) wins++;
  }
  assert.ok(wins >= games - 1, `hard won ${wins} of ${games}`);
});
