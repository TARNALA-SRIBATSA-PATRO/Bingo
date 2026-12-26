// Shogi rules, move generator and bot. Run: node --test games/shogi/
import test from 'node:test';
import assert from 'node:assert/strict';
import game, { judgeRepetition, MAX_PLIES } from './index.js';
import { fromSFEN, toSFEN, perft, START_SFEN } from './core.js';
import { evaluate, baselineWeights, N_WEIGHTS } from './eval.js';
import { botMove, TUNED } from './bot.js';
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
// rng 0.1 -> players[0] is Sente.
const fresh = (opts = {}, now = 1000) => game.setup({ players: [A, B], options: opts, rng: () => 0.1, now });
function at(sfen, opts = {}, now = 1000) {
  const s = fresh(opts, now);
  s.sfen = sfen;
  s.reps = [{ k: sfen.split(' ').slice(0, 3).join(' '), by: -1, chk: false }];
  return s;
}
const mv = (u, promote) => {
  if (u[1] === '*') return { type: 'drop', piece: u[0], to: u.slice(2, 4) };
  const m = { type: 'move', from: u.slice(0, 2), to: u.slice(2, 4) };
  if (promote !== undefined) m.promote = promote;
  else if (u.endsWith('+')) m.promote = true;
  return m;
};
function play(s, ...moves) {
  let now = s.turnStart ?? 1000;
  for (const u of moves) {
    const id = game.actors(s)[0];
    const m = mv(u);
    now += 100;
    const err = game.validate(s, id, m);
    assert.equal(err, null, `${u}: ${err}`);
    s = game.apply(s, id, m, { now });
  }
  return s;
}

test('perft from the start position: 30, 900, 25470', () => {
  const pos = fromSFEN(START_SFEN);
  assert.equal(perft(pos, 1), 30);
  assert.equal(perft(pos, 2), 900);
  assert.equal(perft(pos, 3), 25470);
  assert.equal(toSFEN(pos), START_SFEN);
});

test('setup: options are checked, colours by rng, clocks', () => {
  const s = fresh();
  assert.equal(s.sente, A);
  assert.deepEqual(s.options, { time: '5+10b', impasse: 'on' });
  assert.equal(s.clock[A], 300000);
  assert.equal(s.byo, 10000);
  assert.equal(game.setup({ players: [A, B], rng: () => 0.9 }).sente, B);
  assert.throws(() => fresh({ time: '99' }), /bad-option-time/);
  assert.throws(() => fresh({ impasse: 'maybe' }), /bad-option-impasse/);
  assert.throws(() => game.setup({ players: [A] }), /bad-players/);
  assert.throws(() => game.setup({ players: [A, A] }), /bad-players/);
  assert.deepEqual(game.actors(s), [A]);
});

test('captured pieces go to the hand and can be dropped', () => {
  let s = play(fresh(), '7g7f', '3c3d', '8h2b+');
  let v = game.view(s, B);
  assert.equal(v.hands.s.B, 1);
  assert.equal(v.board[1 * 9 + 7], '+B');
  s = play(s, '3a2b');
  v = game.view(s, A);
  assert.equal(v.hands.g.B, 1);
  assert.ok(v.legal['B*'].includes('5e'));
  s = play(s, 'B*4e');
  assert.equal(game.view(s, A).board[4 * 9 + 5], 'B');
  assert.equal(game.view(s, A).hands.s.B, undefined);
  assert.equal(s.lastMove.drop, 'B');
});

test('nifu: no second unpromoted pawn on a file; dead-square drops are illegal', () => {
  const s = at('k8/9/9/9/9/9/4P4/9/4K4 b PLN 1');
  assert.equal(game.validate(s, A, mv('P*5e')), 'two-pawns');
  assert.equal(game.validate(s, A, mv('P*4e')), null);
  assert.equal(game.validate(s, A, mv('P*4a')), 'illegal-drop');
  assert.equal(game.validate(s, A, mv('L*4a')), 'illegal-drop');
  assert.equal(game.validate(s, A, mv('N*4b')), 'illegal-drop');
  assert.equal(game.validate(s, A, mv('N*4c')), null);
  assert.equal(game.validate(s, A, mv('G*4e')), 'not-in-hand');
  assert.equal(game.validate(s, A, mv('P*5g')), 'square-taken');
  assert.equal(game.validate(s, A, { type: 'drop', piece: 'K', to: '4e' }), 'bad-piece');
  // A promoted pawn does not count.
  const t = at('k8/9/9/9/9/9/4+P4/9/4K4 b P 1');
  assert.equal(game.validate(t, A, mv('P*5e')), null);
});

test('promotion: a choice in the zone, forced where the piece could never move again', () => {
  const s = at('k8/9/9/4S4/9/9/9/9/4K4 b - 1');
  assert.equal(game.validate(s, A, mv('5d5c')), 'promo-required');
  assert.equal(game.validate(s, A, mv('5d5c', true)), null);
  assert.equal(game.validate(s, A, mv('5d5c', false)), null);
  assert.equal(game.view(s, A).promo['5d5c'], 'choose');
  assert.equal(game.view(s, A).promo['5d5e'], undefined);
  assert.equal(game.view(game.apply(s, A, mv('5d5c', true)), B).board[2 * 9 + 4], '+S');
  assert.equal(game.validate(s, A, { ...mv('5d5c'), promote: 'yes' }), 'bad-promo');
  // A pawn reaching the last rank must promote; so must a knight on the last two.
  const p = at('k8/4P4/9/9/2N6/9/9/9/4K4 b - 1');
  assert.equal(game.view(p, A).promo['5b5a'], 'must');
  assert.equal(game.validate(p, A, mv('5b5a', false)), 'must-promote');
  assert.equal(game.validate(p, A, mv('5b5a', true)), null);
  assert.equal(game.view(game.apply(p, A, mv('5b5a')), B).board[4], '+P');
  const n = at('k8/9/2N6/9/9/9/9/9/4K4 b - 1');
  assert.equal(game.validate(n, A, mv('7c8a', false)), 'must-promote');
  // Golds and kings never promote.
  const g = at('k8/9/9/4G4/9/9/9/9/4K4 b - 1');
  assert.equal(game.validate(g, A, mv('5d5c', true)), 'bad-promo');
  assert.equal(game.validate(g, A, mv('5d5c')), null);
});

test('uchifuzume: a pawn drop may check but not checkmate', () => {
  const s = at('7lk/9/7G1/9/9/9/9/9/4K4 b P 1');
  assert.equal(game.validate(s, A, mv('P*1b')), 'illegal-drop');
  assert.ok(!(game.view(s, A).legal['P*'] || []).includes('1b'));
  // Without the gold the drop is a check the king can answer by capturing: legal.
  const t = at('7lk/9/9/9/9/9/9/9/4K4 b P 1');
  assert.equal(game.validate(t, A, mv('P*1b')), null);
  // Checkmate by a dropped gold is fine.
  const g = play(at('7lk/9/8P/9/9/9/9/9/4K4 b G 1'), 'G*1b');
  assert.equal(g.phase, 'over');
  assert.equal(g.reason, 'checkmate');
  assert.equal(g.winner, A);
  assert.deepEqual(game.result(g).winners, [A]);
});

test('a move that leaves your own king in check is illegal', () => {
  const s = at('4r3k/9/9/9/9/9/9/4G4/4K4 b - 1');
  assert.equal(game.validate(s, A, mv('5h4h')), 'illegal-move');
  assert.equal(game.validate(s, A, mv('5h5g')), null);
  assert.equal(game.view(s, A).check, null);
});

test('sennichite: the same position four times is a draw', () => {
  let s = fresh();
  const cycle = ['5i4h', '5a4b', '4h5i', '4b5a'];
  s = play(s, ...cycle, ...cycle);
  assert.equal(s.phase, 'play');
  s = play(s, ...cycle);
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'repetition');
  assert.equal(s.draw, true);
  assert.equal(game.result(s).scores[A], 0.5);
});

test('perpetual check: the checking side loses the repetition', () => {
  const reps = [{ k: 'x', by: -1, chk: false }];
  for (let i = 0; i < 3; i++) reps.push({ k: 'y', by: 0, chk: true }, { k: 'z', by: 1, chk: false }, { k: 'w', by: 0, chk: true }, { k: 'x', by: 1, chk: false });
  assert.deepEqual(judgeRepetition(reps, A, B), { winner: B, reason: 'perpetual-check' });
  const mixed = reps.map((r) => (r.k === 'w' ? { ...r, chk: false } : r));
  assert.deepEqual(judgeRepetition(mixed, A, B), { winner: null, reason: 'repetition' });
  // A real one: Sente's dragon checks from 2c and 1c while Gote's king steps between 2a and 1a.
  let s = at('7k1/9/8+R/9/9/9/9/9/4K4 b - 1');
  const loop = ['1c2c', '2a1a', '2c1c', '1a2a'];
  s = play(s, ...loop, ...loop, ...loop);
  assert.equal(s.phase, 'over');
  assert.equal(s.reason, 'perpetual-check');
  assert.equal(s.winner, B);
});

test('entering-king declaration (27-point rule)', () => {
  const sfen = '4K4/RBGGSSPP1/PP7/9/9/9/9/9/8k b RB 1';
  const s = at(sfen);
  assert.equal(game.view(s, A).canDeclare, true);
  assert.equal(game.validate(s, B, { type: 'declare' }), 'not-your-turn');
  const d = game.apply(s, A, { type: 'declare' }, { now: 1100 });
  assert.equal(d.reason, 'impasse');
  assert.equal(d.winner, A);
  const off = at(sfen, { impasse: 'off' });
  assert.equal(game.validate(off, A, { type: 'declare' }), 'no-impasse');
  assert.equal(game.view(off, A).canDeclare, false);
  const short = at('4K4/RBGGSSPP1/PP7/9/9/9/9/9/8k b - 1');
  assert.equal(game.validate(short, A, { type: 'declare' }), 'cannot-declare');
  assert.equal(game.validate(fresh(), A, { type: 'declare' }), 'cannot-declare');
  assert.equal(game.validate(s, A, { type: 'declare', x: 1 }), 'bad-move');
});

test('byoyomi clock: main time, then a fixed time per move', () => {
  let s = fresh({ time: '5+10b' }, 0);
  assert.equal(game.deadline(s), 310000);
  // Uses all main time plus 5 s of byoyomi: still in time.
  s = game.apply(s, A, mv('7g7f'), { now: 305000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.clock[A], 0);
  s = game.apply(s, B, mv('3c3d'), { now: 306000 });
  assert.equal(game.deadline(s), 316000);
  assert.equal(game.onDeadline(s, { now: 315000 }), s);
  const late = game.apply(s, A, mv('2g2f'), { now: 316500 });
  assert.equal(late.reason, 'timeout');
  assert.equal(late.winner, B);
  const t = game.onDeadline(s, { now: 316000 });
  assert.equal(t.reason, 'timeout');
  assert.equal(t.winner, B);
});

test('fischer clock: increment after each move', () => {
  let s = fresh({ time: '3+2' }, 0);
  s = game.apply(s, A, mv('7g7f'), { now: 10000 });
  assert.equal(s.clock[A], 180000 - 10000 + 2000);
  assert.equal(game.deadline(s), 10000 + 180000);
  const v = game.view(s, A);
  assert.equal(v.clock.running, B);
  assert.equal(v.clock.byo, 0);
});

test('resign, draw offers and leaving', () => {
  const s = fresh();
  const r = game.apply(s, B, { type: 'resign' });
  assert.equal(r.winner, A);
  assert.equal(r.reason, 'resign');
  let d = game.apply(s, A, { type: 'offer-draw' });
  assert.equal(game.validate(d, A, { type: 'offer-draw' }), 'draw-already-offered');
  assert.equal(game.validate(d, A, { type: 'accept-draw' }), 'no-draw-offer');
  d = game.apply(d, B, { type: 'accept-draw' });
  assert.equal(d.draw, true);
  assert.equal(d.reason, 'agreement');
  let e = game.apply(s, A, { type: 'offer-draw' });
  e = game.apply(e, B, { type: 'decline-draw' });
  assert.equal(e.drawOffer, null);
  assert.equal(e.drawDeclined, B);
  const left = game.removePlayer(s, A);
  assert.equal(left.winner, B);
  assert.equal(left.reason, 'left');
  assert.equal(game.removePlayer(left, B), left);
  assert.equal(game.removePlayer(s, 'zed'), s);
});

test('hostile input is rejected', () => {
  const s = fresh();
  assert.equal(game.validate(s, B, mv('3c3d')), 'not-your-turn');
  assert.equal(game.validate(s, 'zed', mv('7g7f')), 'not-a-player');
  for (const bad of [null, 1, 'x', [], {}, { type: 'fly' }, { type: 'move', from: 7, to: '7f' }, { type: 'move', from: '0z', to: '7f' },
    { type: 'move', from: '7g', to: '7f', extra: 1 }, { type: 'drop', piece: 'P', to: '5e', from: '5e' }, { type: 'resign', x: 1 }]) {
    assert.notEqual(game.validate(s, A, bad), null, JSON.stringify(bad));
  }
  assert.equal(game.validate(s, A, mv('5e5d')), 'no-piece');
  assert.equal(game.validate(s, A, mv('3c3d')), 'not-your-piece');
  assert.equal(game.validate(s, A, mv('7g7e')), 'illegal-move');
  assert.equal(game.validate(s, A, mv('P*5e')), 'not-in-hand');
  assert.throws(() => game.apply(s, B, mv('3c3d')), /not-your-turn/);
  const over = game.apply(s, A, { type: 'resign' });
  assert.equal(game.validate(over, B, mv('3c3d')), 'game-over');
  assert.deepEqual(game.actors(over), []);
});

test('move limit draws a very long game', () => {
  const s = fresh();
  s.moves = new Array(MAX_PLIES - 1).fill('P-1f');
  const t = play(s, '7g7f');
  assert.equal(t.reason, 'move-limit');
  assert.equal(t.draw, true);
});

test('deterministic, plain JSON views, apply does not mutate', () => {
  const seq = ['7g7f', '3c3d', '8h2b+', '3a2b', 'B*4e'];
  const a = play(fresh(), ...seq), b = play(fresh(), ...seq);
  assert.deepEqual(a, b);
  const s = fresh();
  const before = JSON.stringify(s);
  game.apply(s, A, mv('7g7f'), { now: 2000 });
  assert.equal(JSON.stringify(s), before);
  const v = game.view(a, null);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.equal(v.board.length, 81);
  assert.equal(Object.values(game.view(s, A).legal).flat().length, 30);
});

test('evaluation and policy', () => {
  assert.equal(TUNED.length, N_WEIGHTS);
  assert.ok(Array.isArray(policy.weights));
  assert.ok(JSON.stringify(policy).length < 60000);
  const pos = fromSFEN(START_SFEN);
  assert.ok(Math.abs(evaluate(pos, baselineWeights())) < 50);
  // A rook up is clearly better.
  const up = fromSFEN('lnsgkgsnl/7b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1');
  assert.ok(evaluate(up, TUNED) > 300);
});

test('bot: legal moves at every level from its own view, quickly', () => {
  const rng = mulberry32(5);
  let s = fresh({}, 0);
  const times = [];
  for (let ply = 0; ply < 40 && s.phase === 'play'; ply++) {
    const id = game.actors(s)[0];
    const diff = ['easy', 'medium', 'hard'][ply % 3];
    const t = performance.now();
    const r = botMove(game.view(s, id), id, diff, rng);
    if (diff === 'hard') times.push(performance.now() - t);
    assert.ok(r && r.move, 'a move');
    assert.ok(r.thinkMs >= 0);
    assert.equal(game.validate(s, id, r.move), null, JSON.stringify(r.move));
    s = game.apply(s, id, r.move, { now: ply * 10 });
  }
  times.sort((a, b) => a - b);
  assert.ok(times[Math.floor(times.length / 2)] < 100, `median ${times[Math.floor(times.length / 2)]}`);
  assert.ok(times[times.length - 1] < 250, `max ${times[times.length - 1]}`);
  assert.equal(botMove(game.view(s, B), 'nobody', 'hard', rng), null);
});

test('bot declares when it can, and takes a mate in one', () => {
  const d = at('4K4/RBGGSSPP1/PP7/9/9/9/9/9/8k b RB 1');
  assert.deepEqual(botMove(game.view(d, A), A, 'easy', () => 0.5).move, { type: 'declare' });
  const m = at('7lk/9/8P/9/9/9/9/9/4K4 b G 1');
  const r = botMove(game.view(m, A), A, 'hard', () => 0.5);
  assert.deepEqual(r.move, { type: 'drop', piece: 'G', to: '1b' });
});

test('hard bot beats a random player', () => {
  const rng = mulberry32(11);
  let wins = 0;
  for (let g = 0; g < 2; g++) {
    let s = game.setup({ players: [A, B], rng: () => (g ? 0.9 : 0.1), now: 0 });
    for (let ply = 0; ply < 300 && s.phase === 'play'; ply++) {
      const id = game.actors(s)[0];
      const v = game.view(s, id);
      let move;
      if (id === A) move = botMove(v, id, 'hard', rng).move;
      else {
        const keys = Object.keys(v.legal);
        const f = keys[Math.floor(rng() * keys.length)];
        const to = v.legal[f][Math.floor(rng() * v.legal[f].length)];
        move = mv(f.endsWith('*') ? `${f[0]}*${to}` : f + to);
        if (v.promo[f + to]) move.promote = v.promo[f + to] === 'must' || rng() < 0.5;
      }
      s = game.apply(s, id, move, { now: ply });
    }
    if (s.winner === A) wins++;
  }
  assert.equal(wins, 2);
});
