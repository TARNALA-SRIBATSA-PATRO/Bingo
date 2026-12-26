// Chess rules, move generator and bot. Run: node --test games/chess/chess.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import game from './index.js';
import { fromFEN, toFEN, perft, START_FEN, legalMoves, makeMove, moveToUci, findUci } from './core.js';
import { evaluate, baselineWeights, N_WEIGHTS } from './eval.js';
import { botMove, chooseMove, TUNED } from './bot.js';
import policy from './policy.json' with { type: 'json' };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = 'alice', B = 'bob';
// rng 0.1 -> players[0] is White.
const fresh = (opts = {}, now = 1000) => game.setup({ players: [A, B], options: opts, rng: () => 0.1, now });

// Build a state at an arbitrary FEN (White = alice).
function at(fen, now = 1000) {
  const s = fresh({}, now);
  s.fen = fen;
  s.reps = [];
  return s;
}

function play(s, ...moves) {
  let now = s.turnStart ?? 1000;
  for (const u of moves) {
    const id = game.actors(s)[0];
    const mv = { type: 'move', from: u.slice(0, 2), to: u.slice(2, 4) };
    if (u.length > 4) mv.promo = u[4];
    now += 100;
    const err = game.validate(s, id, mv);
    assert.equal(err, null, `${u}: ${err}`);
    s = game.apply(s, id, mv, { now });
  }
  return s;
}

test('perft: start position depth 4 = 197281', () => {
  assert.equal(perft(fromFEN(START_FEN), 1), 20);
  assert.equal(perft(fromFEN(START_FEN), 3), 8902);
  assert.equal(perft(fromFEN(START_FEN), 4), 197281);
});

test('perft: Kiwipete depth 3 = 97862, plus positions 3-5', () => {
  assert.equal(perft(fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'), 3), 97862);
  assert.equal(perft(fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 4), 43238);
  assert.equal(perft(fromFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), 3), 9467);
  assert.equal(perft(fromFEN('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8'), 3), 62379);
});

test('setup: options, colours by rng, clocks', () => {
  const s = fresh();
  assert.equal(s.white, A);
  assert.equal(game.setup({ players: [A, B], rng: () => 0.9 }).white, B);
  assert.equal(s.options.time, '5+0');
  assert.equal(s.clock[A], 300000);
  assert.equal(fresh({ time: '3+2' }).inc, 2000);
  assert.equal(fresh({ time: '10+0' }).clock[B], 600000);
  assert.equal(fresh({ time: '15+10' }).inc, 10000); assert.equal(fresh({ time: '15+10' }).clock[A], 900000);
  assert.throws(() => fresh({ time: '1+0' }), /bad-option-time/);
  assert.throws(() => game.setup({ players: [A, A] }), /bad-players/);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.deadline(s), 1000 + 300000);
});

test('view: board, legal moves, check, captured, SAN, clocks', () => {
  let s = fresh();
  let v = game.view(s, A);
  assert.equal(v.board.length, 64);
  assert.equal(v.board[0], 'r');
  assert.equal(v.board[60], 'K');
  assert.deepEqual(v.legal.e2.sort(), ['e3', 'e4']);
  assert.equal(Object.values(v.legal).flat().length, 20);
  assert.equal(v.side, 'w');
  assert.equal(v.turn, A);
  assert.deepEqual(v.colors, { [A]: 'w', [B]: 'b' });
  s = play(s, 'e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5e5');
  v = game.view(s, null);
  assert.deepEqual(v.moves, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qe5+']);
  assert.equal(v.check, 'e1');
  assert.deepEqual(v.captured, { w: ['p'], b: ['p'] });
  assert.deepEqual(v.lastMove, { from: 'd5', to: 'e5', san: 'Qe5+', by: B });
  assert.equal(v.clock.running, A);
  assert.equal(v.clock.since, 1600);
  // Only check evasions are legal.
  for (const [from, tos] of Object.entries(v.legal)) for (const to of tos) {
    const t = game.apply(s, A, { type: 'move', from, to }, { now: 1700 });
    assert.equal(game.view(t, null).check, null);
  }
});

test('castling: both sides, and every blocking condition', () => {
  const base = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
  let s = play(at(base), 'e1g1');
  assert.ok(s.fen.startsWith('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4RK1 b kq'));
  assert.equal(s.moves[0], 'O-O');
  s = play(s, 'e8c8');
  assert.ok(s.fen.startsWith('2kr3r/'));
  assert.equal(s.moves[1], 'O-O-O');
  // Through check (f1 attacked), out of check, into check, blocked, rights lost.
  assert.equal(game.validate(at('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1'), A, { type: 'move', from: 'e1', to: 'g1' }), 'illegal-move');
  assert.equal(game.validate(at('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1'), A, { type: 'move', from: 'e1', to: 'c1' }), 'illegal-move');
  assert.equal(game.validate(at('4k3/8/8/8/8/8/6r1/R3K2R w KQ - 0 1'), A, { type: 'move', from: 'e1', to: 'g1' }), 'illegal-move');
  assert.equal(game.validate(at('4k3/8/8/8/8/8/8/RN2K2R w KQ - 0 1'), A, { type: 'move', from: 'e1', to: 'c1' }), 'illegal-move');
  // b1 attacked does not stop queen-side castling.
  assert.equal(game.validate(at('4k3/8/8/8/8/8/1r6/R3K2R w KQ - 0 1'), A, { type: 'move', from: 'e1', to: 'c1' }), null);
  s = play(at('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'h1h2', 'a8a7', 'h2h1', 'a7a8');
  assert.equal(game.validate(s, A, { type: 'move', from: 'e1', to: 'g1' }), 'illegal-move');
  assert.equal(game.validate(s, A, { type: 'move', from: 'e1', to: 'c1' }), null);
  s = play(s, 'e1d1', 'e8d8', 'd1e1', 'd8e8');
  assert.equal(game.validate(s, A, { type: 'move', from: 'e1', to: 'c1' }), 'illegal-move');
  // Capturing a rook removes the right.
  s = play(at('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'a1a8');
  assert.ok(/ b Kk /.test(s.fen), s.fen);
});

test('en passant: capture, expiry, and the pinned case', () => {
  let s = play(fresh(), 'e2e4', 'a7a6', 'e4e5', 'd7d5');
  assert.ok(game.view(s, A).legal.e5.includes('d6'));
  s = play(s, 'e5d6');
  assert.equal(s.moves.at(-1), 'exd6');
  assert.deepEqual(s.captured.w, ['p']);
  assert.equal(game.view(s, null).board[3 * 8 + 3], '');
  // Expires after one move.
  s = play(fresh(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'a2a3', 'a6a5');
  assert.ok(!game.view(s, A).legal.e5?.includes('d6'));
  // Horizontal pin: taking en passant would expose the king.
  const pinB = at('8/8/8/8/k2Pp2Q/8/8/4K3 b - d3 0 1');
  assert.equal(game.validate(pinB, B, { type: 'move', from: 'e4', to: 'd3' }), 'illegal-move');
  const pin = at('8/8/8/K2pP2r/8/8/8/7k w - d6 0 1');
  assert.equal(game.validate(pin, A, { type: 'move', from: 'e5', to: 'd6' }), 'illegal-move');
});

test('promotion: choose piece, required, rejected when not a promotion', () => {
  const s = at('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  assert.equal(game.validate(s, A, { type: 'move', from: 'a7', to: 'a8' }), 'promo-required');
  assert.equal(game.validate(s, A, { type: 'move', from: 'a7', to: 'a8', promo: 'k' }), 'bad-promo');
  assert.equal(game.validate(s, A, { type: 'move', from: 'a7', to: 'a8', promo: 'Q' }), 'bad-promo');
  for (const p of ['q', 'r', 'b', 'n']) {
    const t = game.apply(s, A, { type: 'move', from: 'a7', to: 'a8', promo: p }, { now: 1100 });
    assert.equal(game.view(t, null).board[0], p.toUpperCase());
  }
  const t = game.apply(s, A, { type: 'move', from: 'a7', to: 'a8', promo: 'n' }, { now: 1100 });
  assert.equal(t.moves[0], 'a8=N');
  assert.equal(game.validate(fresh(), A, { type: 'move', from: 'e2', to: 'e4', promo: 'q' }), 'bad-promo');
  // Capture-promotion with check.
  const u = play(at('1r5k/P7/8/8/8/8/8/K7 w - - 0 1'), 'a7b8q');
  assert.equal(u.moves[0], 'axb8=Q+');
});

test('checkmate and stalemate', () => {
  let s = play(fresh(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'checkmate');
  assert.equal(s.moves.at(-1), 'Qh4#');
  assert.deepEqual(game.result(s), { winners: [B], draw: false, scores: { [A]: 0, [B]: 1 }, reason: 'checkmate' });
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, A, { type: 'move', from: 'e2', to: 'e4' }), 'game-over');
  s = play(at('7k/8/6Q1/8/8/8/8/K7 w - - 0 1'), 'g6f7');
  assert.equal(s.reason, 'stalemate');
  assert.equal(game.result(s).draw, true);
  assert.deepEqual(game.result(s).scores, { [A]: 0.5, [B]: 0.5 });
});

test('draws: insufficient material, threefold, fifty-move', () => {
  assert.equal(play(at('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1'), 'e1d2').reason, 'insufficient');
  assert.equal(play(at('4k3/8/8/8/8/8/3n4/4K1B1 w - - 0 1'), 'e1d2').reason, 'insufficient');
  // Same-coloured bishops only.
  assert.equal(play(at('4k3/8/8/2b5/8/8/3n4/2B1K3 w - - 0 1'), 'e1d2').reason, 'insufficient');
  assert.equal(play(at('3kb3/8/8/8/8/8/3r4/2B1K3 w - - 0 1'), 'e1d2').phase, 'play');
  let s = play(fresh(), 'g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1');
  assert.equal(s.phase, 'play');
  s = play(s, 'f6g8');
  assert.equal(s.reason, 'threefold');
  // Fifty-move rule: the 100th half-move without capture or pawn move.
  s = play(at('4k3/8/8/8/8/8/8/R3K3 w - - 99 80'), 'a1a2');
  assert.equal(s.reason, 'fifty-move');
  // Mate on the 100th half-move is still mate.
  s = play(at('k7/8/1K6/8/8/8/8/7R w - - 99 80'), 'h1h8');
  assert.equal(s.reason, 'checkmate');
});

test('clocks: elapsed time, increment, flag fall, insufficient-material flag', () => {
  let s = fresh({ time: '3+2' }, 0);
  s = game.apply(s, A, { type: 'move', from: 'e2', to: 'e4' }, { now: 5000 });
  assert.equal(s.clock[A], 180000 - 5000 + 2000);
  assert.equal(s.turnStart, 5000);
  assert.equal(game.deadline(s), 5000 + 180000);
  s = game.apply(s, B, { type: 'move', from: 'e7', to: 'e5' }, { now: 6000 });
  assert.equal(s.clock[B], 181000);
  // Early onDeadline does nothing; on time, the mover loses.
  assert.equal(game.onDeadline(s, { now: 7000 }), s);
  const f = game.onDeadline(s, { now: game.deadline(s) });
  assert.equal(f.reason, 'timeout');
  assert.equal(f.winner, B);
  assert.equal(f.clock[A], 0);
  // A move that arrives after the flag fell loses instead.
  const late = game.apply(s, A, { type: 'move', from: 'g1', to: 'f3' }, { now: game.deadline(s) + 10 });
  assert.equal(late.reason, 'timeout');
  assert.equal(late.moves.length, 2);
  // Opponent with a lone king (or king and one minor) cannot win on time.
  const k = at('4k3/8/8/8/8/8/PPPP4/4K3 w - - 0 1', 0);
  assert.equal(game.onDeadline(k, { now: game.deadline(k) }).reason, 'timeout-insufficient');
  const k2 = at('4kn2/8/8/8/8/8/PPPP4/4K3 w - - 0 1', 0);
  assert.equal(game.onDeadline(k2, { now: game.deadline(k2) }).draw, true);
  const k3 = at('4k3/7p/8/8/8/8/PPPP4/4K3 w - - 0 1', 0);
  assert.equal(game.onDeadline(k3, { now: game.deadline(k3) }).winner, B);
});

test('resign and draw offers', () => {
  let s = fresh();
  const r = game.apply(s, B, { type: 'resign' }, { now: 1200 });
  assert.equal(r.winner, A);
  assert.equal(r.reason, 'resign');
  assert.equal(game.validate(s, A, { type: 'accept-draw' }), 'no-draw-offer');
  s = game.apply(s, B, { type: 'offer-draw' }, { now: 1100 }); // off-turn offer is fine
  assert.equal(game.view(s, A).drawOffer, B);
  assert.equal(game.validate(s, B, { type: 'offer-draw' }), 'draw-already-offered');
  assert.equal(game.validate(s, A, { type: 'offer-draw' }), 'draw-pending');
  assert.equal(game.validate(s, B, { type: 'accept-draw' }), 'no-draw-offer');
  const d = game.apply(s, A, { type: 'accept-draw' }, { now: 1300 });
  assert.equal(d.reason, 'agreement');
  assert.equal(d.draw, true);
  const dec = game.apply(s, A, { type: 'decline-draw' }, { now: 1300 });
  assert.equal(dec.drawOffer, null);
  assert.equal(dec.drawDeclined, A);
  // Moving declines an offer implicitly.
  const mv = game.apply(s, A, { type: 'move', from: 'e2', to: 'e4' }, { now: 1300 });
  assert.equal(mv.drawOffer, null);
  // At most three offers per player.
  let t = fresh();
  for (let i = 0; i < 3; i++) { t = game.apply(t, A, { type: 'offer-draw' }); t = game.apply(t, B, { type: 'decline-draw' }); }
  assert.equal(game.validate(t, A, { type: 'offer-draw' }), 'too-many-offers');
  assert.equal(game.validate(fresh(), A, { type: 'resign', extra: 1 }), 'bad-move');
});

test('removePlayer: the other player wins', () => {
  const s = game.removePlayer(fresh(), A);
  assert.equal(s.winner, B);
  assert.equal(s.reason, 'left');
  assert.equal(s.left, A);
  assert.equal(game.removePlayer(s, B), s);
});

test('hostile input is rejected', () => {
  const s = fresh();
  const bad = [
    [null, 'bad-move'], [[], 'bad-move'], ['e2e4', 'bad-move'], [{}, 'bad-move'], [{ type: 'teleport' }, 'bad-move'],
    [{ type: 'move', from: 'e9', to: 'e4' }, 'bad-square'], [{ type: 'move', from: 'E2', to: 'e4' }, 'bad-square'],
    [{ type: 'move', from: 52, to: 36 }, 'bad-square'], [{ type: 'move', from: 'e2' }, 'bad-square'],
    [{ type: 'move', from: 'e2', to: 'e4', x: 1 }, 'bad-move'], [{ type: 'move', from: 'e2', to: 'e4', promo: null }, 'bad-promo'],
    [{ type: 'move', from: 'e7', to: 'e5' }, 'not-your-piece'], [{ type: 'move', from: 'e4', to: 'e5' }, 'no-piece'],
    [{ type: 'move', from: 'e2', to: 'e5' }, 'illegal-move'], [{ type: 'move', from: 'e1', to: 'e2' }, 'illegal-move'],
    [{ type: 'move', from: 'e2', to: 'e2' }, 'illegal-move'], [{ type: 'move', from: '__proto__', to: 'e4' }, 'bad-square'],
  ];
  for (const [mv, code] of bad) assert.equal(game.validate(s, A, mv), code, JSON.stringify(mv));
  assert.equal(game.validate(s, B, { type: 'move', from: 'e7', to: 'e5' }), 'not-your-turn');
  assert.equal(game.validate(s, 'mallory', { type: 'resign' }), 'not-a-player');
  assert.throws(() => game.apply(s, A, { type: 'move', from: 'e2', to: 'e5' }), /illegal-move/);
});

test('purity: no mutation, JSON round-trip, deterministic', () => {
  const s = fresh();
  const snap = JSON.stringify(s);
  const t = game.apply(s, A, { type: 'move', from: 'e2', to: 'e4' }, { now: 2000 });
  game.view(s, A); game.actors(s); game.deadline(s); game.onDeadline(s, { now: 1e12 }); game.removePlayer(s, A); game.result(s);
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(t)), t);
  assert.deepEqual(JSON.parse(JSON.stringify(game.view(t, B))), game.view(t, B));
  assert.deepEqual(game.apply(s, A, { type: 'move', from: 'e2', to: 'e4' }, { now: 2000 }), t);
  // FEN round trip through the core.
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  assert.equal(toFEN(fromFEN(fen)), fen);
  assert.equal(fromFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN w KQkq - 0 1'), null);
  assert.equal(fromFEN('8/8/8/8/8/8/8/8 w - - 0 1'), null);
});

test('evaluation: feature vector reproduces the score', () => {
  const W = TUNED;
  assert.equal(W.length, N_WEIGHTS);
  for (const fen of [START_FEN, 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R b KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1']) {
    const pos = fromFEN(fen);
    const f = new Float64Array(N_WEIGHTS);
    const e = evaluate(pos, W, f);
    const dot = f.reduce((s, v, i) => s + v * W[i], 0);
    assert.ok(Math.abs((pos.side === 0 ? e : -e) - dot) < 1e-6);
  }
  assert.equal(evaluate(fromFEN(START_FEN), baselineWeights()), 0);
});

// ---- Bot ----

function botGame(white, black, seed, { randomPlies = 4, maxPlies = 240 } = {}) {
  const rng = mulberry32(seed);
  let s = game.setup({ players: ['w', 'b'], rng: () => 0.1, now: 0 });
  let now = 0;
  for (let ply = 0; ply < maxPlies && s.phase === 'play'; ply++) {
    const id = game.actors(s)[0];
    const v = game.view(s, id);
    let move;
    const who = id === 'w' ? white : black;
    if (who === 'random' || ply < randomPlies) {
      const from = Object.keys(v.legal);
      const f = from[Math.floor(rng() * from.length)];
      const to = v.legal[f][Math.floor(rng() * v.legal[f].length)];
      move = { type: 'move', from: f, to };
      if (v.board[(8 - Number(f[1])) * 8 + 'abcdefgh'.indexOf(f[0])].toLowerCase() === 'p' && (to[1] === '8' || to[1] === '1')) move.promo = 'q';
    } else {
      const pos = fromFEN(v.fen);
      const r = chooseMove(pos, who.level, rng, { W: who.W || TUNED, maxNodes: who.nodes, timeMs: Infinity });
      const u = moveToUci(r.move);
      move = { type: 'move', from: u.slice(0, 2), to: u.slice(2, 4) };
      if (u[4]) move.promo = u[4];
    }
    now += 10;
    s = game.apply(s, id, move, { now });
  }
  if (s.phase === 'play') return 0.5;
  return s.draw ? 0.5 : s.winner === 'w' ? 1 : 0;
}

test('bot: hard beats a random mover in 20 of 20 games', { timeout: 300000 }, () => {
  const hard = { level: 'hard', nodes: 6000 };
  let wins = 0;
  for (let g = 0; g < 20; g++) {
    const r = g % 2 === 0 ? botGame(hard, 'random', 100 + g, { randomPlies: 0 }) : 1 - botGame('random', hard, 100 + g, { randomPlies: 0 });
    if (r === 1) wins++;
  }
  assert.equal(wins, 20);
});

test('bot: hard beats medium more than 70% (seeded, colours swapped)', { timeout: 600000 }, () => {
  const hard = { level: 'hard', nodes: 40000 }, medium = { level: 'medium' };
  let score = 0, n = 0;
  for (let g = 0; g < 8; g++) {
    score += botGame(hard, medium, 500 + g);
    score += 1 - botGame(medium, hard, 500 + g);
    n += 2;
  }
  assert.ok(score / n > 0.7, `hard scored ${score}/${n}`);
});

test('bot: tuned weights beat the untuned baseline over a seeded match', { timeout: 600000 }, () => {
  assert.ok(Array.isArray(policy.weights), 'policy.json has no trained weights: run node tools/train-chess.mjs');
  const tuned = { level: 'hard', nodes: 4000, W: TUNED }, base = { level: 'hard', nodes: 4000, W: baselineWeights() };
  let score = 0, n = 0;
  for (let g = 0; g < 12; g++) {
    score += botGame(tuned, base, 900 + g, { randomPlies: 6 });
    score += 1 - botGame(base, tuned, 900 + g, { randomPlies: 6 });
    n += 2;
  }
  assert.ok(score / n > 0.55, `tuned scored ${score}/${n}`);
});

test('bot: legal answers, speed, draw offers, every level', () => {
  let s = fresh({}, 0);
  s = play(s, 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6');
  for (const level of ['easy', 'medium', 'hard']) {
    const v = game.view(s, A);
    const t0 = performance.now();
    const r = botMove(v, A, level, mulberry32(3));
    const ms = performance.now() - t0;
    assert.equal(game.validate(s, A, r.move), null, level);
    assert.ok(ms < 400, `${level} took ${ms} ms`);
    assert.ok(r.thinkMs >= 300 && r.thinkMs <= 2000, `thinkMs ${r.thinkMs}`);
  }
  assert.equal(botMove(game.view(s, B), B, 'hard', Math.random), null); // not its turn
  // Finds mate in one.
  const m = at('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  const r = botMove(game.view(m, A), A, 'medium', mulberry32(1));
  assert.deepEqual(r.move, { type: 'move', from: 'a1', to: 'a8' });
  // Accepts a draw when clearly losing, plays on when winning.
  let lost = at('4k3/8/8/8/8/8/qq6/4K3 w - - 0 1');
  lost = game.apply(lost, B, { type: 'offer-draw' });
  assert.equal(botMove(game.view(lost, A), A, 'hard', mulberry32(2)).move.type, 'accept-draw');
  let won = at('4k3/8/8/8/8/8/QQ6/4K3 w - - 0 1');
  won = game.apply(won, B, { type: 'offer-draw' });
  assert.equal(botMove(game.view(won, A), A, 'hard', mulberry32(2)).move.type, 'move');
  // Time trouble: short pause.
  const tt = at(START_FEN);
  tt.clock[A] = 5000;
  assert.ok(botMove(game.view(tt, A), A, 'hard', mulberry32(4)).thinkMs < 400);
  void legalMoves; void makeMove; void findUci;
});
