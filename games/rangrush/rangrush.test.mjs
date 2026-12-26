import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { makeDeck, cardPoints, fits, playableCards, ROUND_PAUSE_MS, COLORS, CALL_PENALTY, isCard } from './index.js';
import { botMove, chooseMove, HARD_W, DEFAULT_W } from './bot.js';

const A = 'a', B = 'b', C = 'c', D = 'd', E = 'e', F = 'f';
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = (n = 5) => mulberry32(n);
const start = (players = [A, B], options = {}, seed = 1) => game.setup({ players, options, rng: mulberry32(seed), now: 1000 });
const ap = (s, p, m, now = 2000, seed = 3) => game.apply(s, p, m, { rng: mulberry32(seed), now });
const countOf = (arr) => arr.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
// A controlled state: hands, top card, colour in force; the stock holds the rest of the deck
// (or `stock`, whose last element is drawn first).
function rig(players, hands, top, { color, stock, options, turn } = {}) {
  const s = start(players, options);
  for (const p of players) s.hands[p] = hands[p].slice();
  s.discard = [top];
  s.color = color || top[0];
  if (stock) s.stock = stock.slice();
  else {
    const left = countOf(makeDeck());
    for (const c of [top, ...Object.values(s.hands).flat()]) left.set(c, (left.get(c) || 0) - 1);
    s.stock = [];
    for (const [c, n] of left) for (let k = 0; k < n; k++) s.stock.push(c);
  }
  s.turn = turn || players[0];
  return s;
}

test('deck: 112 cards, original composition', () => {
  const deck = makeDeck();
  assert.equal(deck.length, 112);
  const m = countOf(deck);
  for (const col of COLORS) {
    for (let n = 1; n <= 9; n++) assert.equal(m.get(col + n), 2, `${col}${n}`);
    for (const f of ['S', 'U', 'D', 'H']) assert.equal(m.get(col + f), 2, `${col}${f}`);
    assert.equal(m.get(col + '0'), undefined, 'no zero cards');
  }
  assert.equal(m.get('W'), 4);
  assert.equal(m.get('T'), 4);
  assert.equal(deck.filter((c) => /^[MPRL][1-9]$/.test(c)).length, 72);
  for (const c of deck) assert.ok(isCard(c), c);
  assert.equal(isCard('M0'), false);
  assert.equal(isCard('X5'), false);
  assert.equal(isCard('WW'), false);
  assert.equal(cardPoints('M7'), 7);
  assert.equal(cardPoints('PS'), 20);
  assert.equal(cardPoints('RU'), 20);
  assert.equal(cardPoints('LD'), 20);
  assert.equal(cardPoints('MH'), 20);
  assert.equal(cardPoints('W'), 40);
  assert.equal(cardPoints('T'), 50);
});

test('setup: deal, options, a number card to start, every card accounted for', () => {
  for (let n = 2; n <= 6; n++) {
    for (let seed = 1; seed < 30; seed++) {
      const ids = [A, B, C, D, E, F].slice(0, n);
      const s = start(ids, {}, seed);
      for (const p of ids) assert.equal(s.hands[p].length, 7);
      const all = [...Object.values(s.hands).flat(), ...s.stock, ...s.discard];
      assert.deepEqual([...countOf(all)].sort(), [...countOf(makeDeck())].sort());
      assert.match(s.discard[0], /^[MPRL][1-9]$/);
      assert.equal(s.color, s.discard[0][0]);
      assert.equal(s.turn, A);
    }
  }
  const s = start();
  assert.deepEqual(s.options, { target: 0, stacking: 1, turnTime: 20 });
  assert.equal(game.deadline(s), 1000 + 20000);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.result(s), null);
  assert.throws(() => start([A, B], { target: 150 }));
  assert.throws(() => start([A, B], { turnTime: 10 }));
  assert.throws(() => start([A, B], { stacking: 2 }));
  assert.throws(() => game.setup({ players: [A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, B, C, D, E, F, 'g'], options: {}, now: 0 }));
  assert.deepEqual(start([A, B], { target: 200, stacking: false, turnTime: 30 }).options, { target: 200, stacking: 0, turnTime: 30 });
  assert.equal(game.minPlayers, 2);
  assert.equal(game.maxPlayers, 6);
});

test('matching: colour or face; wilds anywhere and need a colour', () => {
  const s = rig([A, B], { [A]: ['M3', 'P5', 'R9', 'W', 'T', 'L5'], [B]: ['L1'] }, 'M5');
  assert.equal(game.validate(s, A, { type: 'play', card: 'M3' }), null);
  assert.equal(game.validate(s, A, { type: 'play', card: 'P5' }), null);
  assert.equal(game.validate(s, A, { type: 'play', card: 'R9' }), 'no-match');
  assert.equal(game.validate(s, A, { type: 'play', card: 'W' }), 'need-color');
  assert.equal(game.validate(s, A, { type: 'play', card: 'W', color: 'X' }), 'need-color');
  assert.equal(game.validate(s, A, { type: 'play', card: 'T', color: 'R' }), null);
  assert.equal(game.validate(s, A, { type: 'play', card: 'M3', color: 'R' }), 'bad-move');
  assert.equal(game.validate(s, A, { type: 'play', card: 'L9' }), 'not-in-hand');
  assert.equal(game.validate(s, A, { type: 'play', card: 'M0' }), 'bad-card');
  assert.equal(game.validate(s, A, { type: 'play', card: 'M3', extra: 1 }), 'bad-move');
  assert.equal(game.validate(s, A, null), 'bad-move');
  assert.equal(game.validate(s, A, [1]), 'bad-move');
  assert.equal(game.validate(s, A, { type: 'jump' }), 'bad-move');
  assert.equal(game.validate(s, B, { type: 'play', card: 'L1' }), 'not-your-turn');
  assert.equal(game.validate(s, 'zed', { type: 'draw' }), 'not-a-player');
  const t = ap(s, A, { type: 'play', card: 'W', color: 'R' });
  assert.equal(t.color, 'R');
  assert.equal(t.turn, B);
  assert.equal(t.discard.at(-1), 'W');
  // On a wild, only the chosen colour (or another wild) fits.
  assert.equal(fits('R2', { top: 'W', color: 'R' }), true);
  assert.equal(fits('M2', { top: 'W', color: 'R' }), false);
  assert.equal(fits('T', { top: 'W', color: 'R' }), true);
  // Same action face across colours matches.
  assert.equal(fits('PS', { top: 'MS', color: 'M' }), true);
  assert.equal(fits('PH', { top: 'MH', color: 'M' }), true);
  assert.deepEqual(playableCards(['M1', 'M1', 'P2'], { top: 'M5', color: 'M' }), ['M1']);
  // The state passed in is never mutated.
  const before = JSON.stringify(s);
  ap(s, A, { type: 'play', card: 'M3' });
  assert.equal(JSON.stringify(s), before);
});

test('Ruko skips the next player; Ulta reverses, and with two players acts as a skip', () => {
  let s = rig([A, B, C], { [A]: ['MS', 'M9'], [B]: ['L1'], [C]: ['L2'] }, 'M5');
  s = ap(s, A, { type: 'play', card: 'MS' });
  assert.equal(s.turn, C);
  let u = rig([A, B, C], { [A]: ['MU', 'M9'], [B]: ['L1'], [C]: ['L2'] }, 'M5');
  u = ap(u, A, { type: 'play', card: 'MU' });
  assert.equal(u.dir, -1);
  assert.equal(u.turn, C);
  // Reverse again comes back round the other way.
  u.hands[C] = ['PU', 'P1'];
  u = ap(u, C, { type: 'play', card: 'PU' });
  assert.equal(u.dir, 1);
  assert.equal(u.turn, A);
  let two = rig([A, B], { [A]: ['MU', 'M9', 'M8'], [B]: ['L1'] }, 'M5');
  two = ap(two, A, { type: 'play', card: 'MU' });
  assert.equal(two.dir, 1);
  assert.equal(two.turn, A);
  let sk2 = rig([A, B], { [A]: ['MS', 'M9', 'M8'], [B]: ['L1'] }, 'M5');
  sk2 = ap(sk2, A, { type: 'play', card: 'MS' });
  assert.equal(sk2.turn, A);
});

test('+2 and Toofan: penalties, stacking on, stacking off', () => {
  let s = rig([A, B, C], { [A]: ['MD', 'M9'], [B]: ['PD', 'T', 'L4', 'M1'], [C]: ['L5', 'L6'] }, 'M5');
  s = ap(s, A, { type: 'play', card: 'MD' });
  assert.equal(s.pending, 2);
  assert.equal(s.turn, B);
  assert.equal(game.validate(s, B, { type: 'play', card: 'M1' }), 'must-take-penalty');
  assert.equal(game.validate(s, B, { type: 'pass' }), 'must-take-penalty');
  // Stack a +2 of another colour.
  const st = ap(s, B, { type: 'play', card: 'PD' });
  assert.equal(st.pending, 4);
  assert.equal(st.color, 'P');
  assert.equal(st.turn, C);
  assert.equal(st.lastMove.stacked, true);
  const took = ap(st, C, { type: 'draw' });
  assert.equal(took.hands[C].length, 6);
  assert.equal(took.pending, 0);
  assert.equal(took.turn, A);
  assert.equal(took.lastMove.penalty, true);
  assert.equal(took.lastMove.count, 4);
  // A Toofan stacks on a +2 too, and names the colour.
  const tf = ap(s, B, { type: 'play', card: 'T', color: 'L' });
  assert.equal(tf.pending, 6);
  assert.equal(tf.color, 'L');
  assert.equal(tf.turn, C);
  // Plain Toofan: next draws four and loses the turn.
  let t = rig([A, B, C], { [A]: ['T', 'M9'], [B]: ['L4', 'M1'], [C]: ['L5'] }, 'M5');
  t = ap(t, A, { type: 'play', card: 'T', color: 'P' });
  assert.equal(t.pending, 4);
  t = ap(t, B, { type: 'draw' });
  assert.equal(t.hands[B].length, 6);
  assert.equal(t.turn, C);
  assert.equal(t.color, 'P');
  // Stacking off: only a Dhaal answers a penalty.
  let o = rig([A, B], { [A]: ['MD', 'M9'], [B]: ['PD', 'T', 'RH', 'M1'] }, 'M5', { options: { stacking: 0 } });
  o.options.stacking = 0;
  o = ap(o, A, { type: 'play', card: 'MD' });
  assert.equal(game.validate(o, B, { type: 'play', card: 'PD' }), 'must-take-penalty');
  assert.equal(game.validate(o, B, { type: 'play', card: 'T', color: 'M' }), 'must-take-penalty');
  assert.equal(game.validate(o, B, { type: 'play', card: 'RH' }), null);
  assert.deepEqual(game.view(o, B).playable, ['RH']);
  assert.equal(game.view(o, B).canPass, false);
  assert.equal(game.view(o, B).canDraw, true);
});

test('Dhaal blocks any penalty, of any colour, and sets its colour', () => {
  let s = rig([A, B, C], { [A]: ['T', 'M9'], [B]: ['RH', 'L4', 'M1'], [C]: ['L5', 'R2'] }, 'M5');
  s = ap(s, A, { type: 'play', card: 'T', color: 'P' });
  assert.equal(game.validate(s, B, { type: 'play', card: 'RH' }), null);
  s = ap(s, B, { type: 'play', card: 'RH' });
  assert.equal(s.pending, 0);
  assert.equal(s.color, 'R');
  assert.equal(s.turn, C);
  assert.equal(s.lastMove.blockedN, 4);
  assert.equal(s.hands[B].length, 2);
  // Without a penalty a Dhaal is an ordinary card: colour or face must match.
  const q = rig([A, B], { [A]: ['RH', 'LH', 'M2'], [B]: ['L1'] }, 'M5');
  assert.equal(game.validate(q, A, { type: 'play', card: 'RH' }), 'no-match');
  const r = rig([A, B], { [A]: ['RH', 'M2'], [B]: ['L1'] }, 'PH');
  assert.equal(game.validate(r, A, { type: 'play', card: 'RH' }), null);
  assert.equal(ap(r, A, { type: 'play', card: 'RH' }).lastMove.blockedN, 0);
});

test('draw one: a playable drawn card may be played, otherwise the turn passes', () => {
  let s = rig([A, B], { [A]: ['R9', 'L8'], [B]: ['L1', 'L2'] }, 'M5', { stock: ['P7', 'M6'] });
  assert.equal(game.validate(s, A, { type: 'pass' }), 'draw-first');
  s = ap(s, A, { type: 'draw' });
  assert.equal(s.turn, A);
  assert.equal(s.drew, true);
  assert.equal(s.drawnCard, 'M6');
  const v = game.view(s, A);
  assert.deepEqual(v.playable, ['M6']);
  assert.equal(v.canPass, true);
  assert.equal(v.canDraw, false);
  assert.equal(game.view(s, B).drawnCard, null);
  assert.equal(game.validate(s, A, { type: 'draw' }), 'already-drew');
  assert.equal(game.validate(s, A, { type: 'play', card: 'R9' }), 'only-drawn-card');
  assert.equal(game.validate(s, A, { type: 'play', card: 'M6' }), null);
  const passed = ap(s, A, { type: 'pass' });
  assert.equal(passed.turn, B);
  assert.equal(passed.hands[A].length, 3);
  let u = rig([A, B], { [A]: ['R9', 'L8'], [B]: ['L1', 'L2'] }, 'M5', { stock: ['P7', 'P6'] });
  u = ap(u, A, { type: 'draw' });
  assert.equal(u.turn, B);
  assert.equal(u.hands[A].length, 3);
});

test('stock runs out: the discard pile is shuffled back under the top card', () => {
  let s = rig([A, B], { [A]: ['R9', 'L8'], [B]: ['L1', 'L2'] }, 'M5', { stock: [] });
  s.discard = ['P1', 'P2', 'R3', 'M5'];
  s = ap(s, A, { type: 'draw' });
  assert.equal(s.reshuffles, 1);
  assert.deepEqual(s.discard, ['M5']);
  assert.equal(s.hands[A].length, 3);
  assert.equal(s.stock.length, 2);
  assert.deepEqual([...s.stock, s.hands[A][2]].sort(), ['P1', 'P2', 'R3']);
  // A penalty bigger than what is left draws what there is.
  let p = rig([A, B], { [A]: ['MD', 'M1'], [B]: ['L1'] }, 'M5', { stock: ['P4'] });
  p = ap(p, A, { type: 'play', card: 'MD', call: true });
  p = ap(p, B, { type: 'draw' });
  assert.equal(p.lastMove.count, 2); // one from the stock, one reshuffled (M5 went back in)
  assert.deepEqual(p.discard, ['MD']);
  // Nothing at all to draw: pass is allowed; when everyone is stuck the round is blocked.
  let b = rig([A, B], { [A]: ['R9', 'L8'], [B]: ['L1', 'P2', 'P3'] }, 'M5', { stock: [] });
  assert.equal(game.validate(b, A, { type: 'draw' }), 'nothing-to-draw');
  assert.equal(game.view(b, A).canPass, true);
  b = ap(b, A, { type: 'pass' });
  assert.equal(b.turn, B);
  b = ap(b, B, { type: 'pass' });
  assert.equal(b.phase, 'over');
  assert.equal(b.blocked, true);
  assert.equal(b.roundWinner, A);
});

test('last card: calling with the play keeps you safe', () => {
  let s = rig([A, B, C], { [A]: ['M3', 'M4'], [B]: ['L1', 'M7'], [C]: ['M8'] }, 'M5');
  assert.equal(game.validate(s, A, { type: 'play', card: 'M3', call: 'yes' }), 'bad-move');
  s = ap(s, A, { type: 'play', card: 'M3', call: true });
  assert.equal(s.exposed, null);
  assert.deepEqual(game.view(s, B).called, [A]);
  assert.equal(game.view(s, B).canCatch, false);
  assert.equal(game.validate(s, B, { type: 'catch' }), 'nothing-to-catch');
  s = ap(s, B, { type: 'play', card: 'M7' });
  assert.equal(s.hands[A].length, 1);
  // A call is only allowed when the play leaves exactly one card.
  const t = rig([A, B], { [A]: ['M3', 'M4', 'M6'], [B]: ['L1'] }, 'M5');
  assert.equal(game.validate(t, A, { type: 'play', card: 'M3', call: true }), 'cannot-call');
  assert.equal(game.validate(t, A, { type: 'play', card: 'M3', call: false }), null);
});

test('last card: forgetting, calling late, being caught, and the next move catching you', () => {
  const base = () => ap(rig([A, B, C], { [A]: ['M3', 'M4'], [B]: ['L1', 'M7', 'L9'], [C]: ['M8', 'P1'] }, 'M5'), A, { type: 'play', card: 'M3' });
  // Exposed: a call by A clears it, even off turn.
  let s = base();
  assert.equal(s.exposed, A);
  assert.equal(game.view(s, A).canCall, true);
  assert.equal(game.view(s, B).canCatch, true);
  assert.equal(game.view(s, C).canCatch, true);
  assert.equal(game.view(s, null).canCatch, false);
  assert.equal(game.validate(s, B, { type: 'call' }), 'cannot-call');
  assert.equal(game.validate(s, A, { type: 'catch' }), 'nothing-to-catch');
  assert.equal(game.validate(s, A, { type: 'call', x: 1 }), 'bad-move');
  const called = ap(s, A, { type: 'call' });
  assert.equal(called.exposed, null);
  assert.equal(called.turn, B);
  assert.equal(called.lastMove.type, 'call');
  assert.equal(ap(called, B, { type: 'play', card: 'M7' }).hands[A].length, 1);
  // Caught by a player who is not on turn: A draws two, the turn does not change.
  const caught = ap(s, C, { type: 'catch' });
  assert.equal(caught.hands[A].length, 1 + CALL_PENALTY);
  assert.equal(caught.exposed, null);
  assert.equal(caught.turn, B);
  assert.deepEqual(caught.lastMove, { type: 'catch', by: C, target: A, count: 2, seq: caught.moves });
  assert.equal(game.validate(caught, A, { type: 'call' }), 'cannot-call');
  // The next player moves first: A is caught by that move.
  const moved = ap(s, B, { type: 'play', card: 'M7' });
  assert.equal(moved.hands[A].length, 3);
  assert.deepEqual(moved.lastMove.forgot, { id: A, count: 2 });
  assert.equal(moved.exposed, null);
  // A draw counts as a move too, and so does a timeout.
  assert.equal(ap(s, B, { type: 'draw' }).hands[A].length, 3);
  assert.equal(game.onDeadline(s, { rng: R(), now: 99999 }).hands[A].length, 3);
  // Two players, a Ruko as the second-to-last card: you must call before your own next play.
  let two = rig([A, B], { [A]: ['MS', 'M4'], [B]: ['L1'] }, 'M5');
  two = ap(two, A, { type: 'play', card: 'MS' });
  assert.equal(two.turn, A);
  assert.equal(two.exposed, A);
  const out = ap(two, A, { type: 'play', card: 'M4' });
  assert.equal(out.phase, 'play');
  assert.equal(out.hands[A].length, 2);
  const safe = ap(ap(two, A, { type: 'call' }), A, { type: 'play', card: 'M4' });
  assert.equal(safe.phase, 'over');
  assert.equal(safe.roundWinner, A);
});

test('round win scores the other hands; a final +2 still lands', () => {
  let s = rig([A, B, C], { [A]: ['M3'], [B]: ['T', 'W', 'PS', 'R7'], [C]: ['MH', 'L2'] }, 'M5');
  s = ap(s, A, { type: 'play', card: 'M3' });
  assert.equal(s.phase, 'over');
  assert.equal(s.roundWinner, A);
  assert.equal(s.scores[A], 50 + 40 + 20 + 7 + 20 + 2);
  assert.deepEqual(game.result(s), { winners: [A], draw: false, scores: s.scores });
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, B, { type: 'draw' }), 'game-over');
  let f = rig([A, B, C], { [A]: ['MD'], [B]: ['L1'], [C]: ['L2'] }, 'M5', { stock: ['P9', 'P8', 'P7'] });
  f = ap(f, A, { type: 'play', card: 'MD' });
  assert.equal(f.phase, 'over');
  assert.deepEqual(f.lastMove.finalHit, { id: B, count: 2 });
  assert.equal(f.scores[A], 1 + 7 + 8 + 2);
});

test('points target: between rounds, starter rotates, first to the target wins', () => {
  let s = rig([A, B], { [A]: ['M3'], [B]: ['T'] }, 'M5', { options: { target: 100 } });
  s.options.target = 100;
  s = ap(s, A, { type: 'play', card: 'M3' }, 5000);
  assert.equal(s.phase, 'between');
  assert.equal(s.scores[A], 50);
  assert.equal(game.deadline(s), 5000 + ROUND_PAUSE_MS);
  assert.equal(game.validate(s, B, { type: 'draw' }), 'round-over');
  assert.deepEqual(game.actors(s), []);
  assert.deepEqual(game.view(s, B).reveal, { [A]: [], [B]: ['T'] });
  s = game.onDeadline(s, { rng: R(9), now: 20000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.round, 2);
  assert.equal(s.turn, B);
  assert.equal(s.hands[A].length, 7);
  assert.equal(game.view(s, A).reveal, null);
  // A wins again with 60 in B's hand: 110 >= 100 ends the match.
  s.hands[A] = ['W'];
  s.hands[B] = ['T', 'R5', 'L5'];
  s.turn = A;
  s = ap(s, A, { type: 'play', card: 'W', color: 'L' });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, A);
  assert.equal(s.scores[A], 110);
  assert.equal(s.history.length, 2);
});

test('timeouts: take the penalty, draw one, or pass after a draw', () => {
  let s = rig([A, B], { [A]: ['R9'], [B]: ['L1'] }, 'M5', { stock: ['M2', 'P3'] });
  let t = game.onDeadline(s, { rng: R(), now: 5000 });
  assert.equal(t.hands[A].length, 2);
  assert.equal(t.turn, B); // a timed-out draw never stays to be played
  assert.equal(t.lastMove.auto, true);
  assert.equal(t.timeouts[A], 1);
  assert.equal(t.deadline, 5000 + 20000);
  let p = rig([A, B], { [A]: ['MD', 'M1'], [B]: ['L1'] }, 'M5');
  p = ap(p, A, { type: 'play', card: 'MD' });
  p = game.onDeadline(p, { rng: R(), now: 6000 });
  assert.equal(p.hands[B].length, 3);
  assert.equal(p.pending, 0);
  assert.equal(p.turn, A);
  let d = rig([A, B], { [A]: ['R9'], [B]: ['L1'] }, 'M5', { stock: ['P3', 'M2'] });
  d = ap(d, A, { type: 'draw' });
  assert.equal(d.drew, true);
  d = game.onDeadline(d, { rng: R(), now: 7000 });
  assert.equal(d.lastMove.type, 'pass');
  assert.equal(d.turn, B);
  // Between rounds the deadline deals the next round; over, nothing happens.
  const over = ap(rig([A, B], { [A]: ['M3'], [B]: ['L1'] }, 'M5'), A, { type: 'play', card: 'M3' });
  assert.equal(game.onDeadline(over, { rng: R(), now: 1 }), over);
});

test('leaving players: cards go back, turn moves on, last one standing wins', () => {
  let s = rig([A, B, C], { [A]: ['M1', 'M2'], [B]: ['L1', 'L3'], [C]: ['P1'] }, 'M5');
  const stockBefore = s.stock.length;
  s = game.removePlayer(s, A, { now: 3000 });
  assert.deepEqual(s.players, [B, C]);
  assert.equal(s.turn, B);
  assert.equal(s.stock.length, stockBefore + 2);
  assert.equal(s.deadline, 3000 + 20000);
  assert.equal(game.validate(s, A, { type: 'draw' }), 'not-a-player');
  // An exposed player who leaves is no longer catchable.
  let e = ap(rig([A, B, C], { [A]: ['M1', 'M2'], [B]: ['L1', 'L3'], [C]: ['P1'] }, 'M5'), A, { type: 'play', card: 'M1' });
  e = game.removePlayer(e, A, { now: 1 });
  assert.equal(e.exposed, null);
  assert.equal(game.validate(e, C, { type: 'catch' }), 'nothing-to-catch');
  s = game.removePlayer(s, C, { now: 4000 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, [B]);
  assert.equal(game.removePlayer(s, B, {}), s);
});

test('hidden information: other hands and the stock order never reach a view', () => {
  for (let seed = 1; seed < 15; seed++) {
    let s = start([A, B, C], {}, seed);
    for (let step = 0; step < 40 && s.phase === 'play'; step++) {
      for (const viewer of [A, B, C, null]) {
        const v = game.view(s, viewer);
        assert.equal(JSON.stringify(v).includes('"stock"'), false);
        assert.equal(v.stockCount, s.stock.length);
        for (const other of [A, B, C]) assert.equal(v.counts[other], s.hands[other].length);
        if (viewer) assert.deepEqual(v.hand, s.hands[viewer]);
        else assert.equal(v.hand, null);
        if (viewer !== s.turn) { assert.deepEqual(v.playable, []); assert.equal(v.drawnCard, null); }
        // Nothing in the view lists another player's cards.
        const keys = Object.keys(v).filter((k) => k !== 'hand' && k !== 'playable' && k !== 'drawnCard' && k !== 'top' && k !== 'recent' && k !== 'lastMove');
        for (const k of keys) {
          const json = JSON.stringify(v[k]);
          for (const other of [A, B, C]) {
            if (other === viewer) continue;
            if (v.reveal) continue;
            for (const c of s.hands[other]) if (!['W', 'T'].includes(c)) assert.equal(json.includes(`"${c}"`), false, `${k} leaks ${c}`);
          }
        }
        if (v.lastMove && v.lastMove.type !== 'play') assert.equal('card' in v.lastMove, false);
      }
      const v = game.view(s, s.turn);
      const out = botMove(v, s.turn, 'hard', R(step + seed));
      s = ap(s, s.turn, out.move, 2000 + step, seed * 100 + step);
    }
  }
});

test('determinism: same seed and moves give the same game', () => {
  const run = () => {
    let s = start([A, B, C, D], { stacking: 1 }, 42);
    const r = R(7);
    for (let i = 0; i < 300 && s.phase === 'play'; i++) {
      const out = botMove(game.view(s, s.turn), s.turn, 'medium', r);
      s = game.apply(s, s.turn, out.move, { rng: r, now: 1000 + i });
    }
    return s;
  };
  assert.deepEqual(run(), run());
});

test('bots only make legal moves at every level, quickly, for 2 to 6 players', () => {
  let maxMs = 0;
  for (const level of ['easy', 'medium', 'hard']) {
    for (let n = 2; n <= 6; n++) {
      const ids = [A, B, C, D, E, F].slice(0, n);
      let s = game.setup({ players: ids, options: { stacking: n % 2 }, rng: R(n * 11), now: 0 });
      const r = R(n);
      for (let i = 0; i < 800 && s.phase === 'play'; i++) {
        const t0 = performance.now();
        const out = botMove(game.view(s, s.turn), s.turn, level, r);
        maxMs = Math.max(maxMs, performance.now() - t0);
        assert.ok(out && out.move, 'bot returns a move');
        assert.equal(game.validate(s, s.turn, out.move), null, JSON.stringify(out.move));
        assert.ok(out.thinkMs >= 300 && out.thinkMs <= 2500);
        s = game.apply(s, s.turn, out.move, { rng: r, now: i * 1000 });
      }
      assert.notEqual(s.phase, 'play', `${level} ${n} players finished`);
    }
  }
  assert.ok(maxMs < 100, `slowest bot move ${maxMs.toFixed(1)} ms`);
  // Not its turn: no move.
  const s = start();
  assert.equal(botMove(game.view(s, B), B, 'hard', R()), null);
});

test('bots call their last card, call late if they forgot, and catch others', () => {
  const s = rig([A, B], { [A]: ['M3', 'M4'], [B]: ['L1'] }, 'M5');
  for (let k = 0; k < 20; k++) {
    const out = botMove(game.view(s, A), A, 'hard', R(k));
    assert.equal(out.move.call, true);
  }
  let two = rig([A, B], { [A]: ['MS', 'M4'], [B]: ['L1'] }, 'M5');
  two = ap(two, A, { type: 'play', card: 'MS' });
  assert.deepEqual(botMove(game.view(two, A), A, 'easy', R()).move, { type: 'call' });
  const ex = ap(rig([A, B, C], { [A]: ['M3', 'M4'], [B]: ['L1', 'M7'], [C]: ['P1'] }, 'M5'), A, { type: 'play', card: 'M3' });
  assert.deepEqual(botMove(game.view(ex, B), B, 'hard', R()).move, { type: 'catch' });
});

// Round win rate of `level` bots in seat 0 against two others, over many three-player games.
function levelRate(level, other, games, seed0) {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 3;
    const ids = [A, B, C];
    const lv = (id) => (ids.indexOf(id) === seat ? level : other);
    const r = R(seed0 + g);
    let s = game.setup({ players: ids, options: { stacking: g % 2 }, rng: r, now: 0 });
    for (let i = 0; i < 1500 && s.phase === 'play'; i++) {
      const out = botMove(game.view(s, s.turn), s.turn, lv(s.turn), r);
      s = game.apply(s, s.turn, out.move, { rng: r, now: i * 1000 });
    }
    if (s.roundWinner === ids[seat]) wins++;
  }
  return wins / games;
}

test('the learned policy is small and the levels are ordered: hard > medium > easy', () => {
  const size = fs.statSync(new URL('./policy.json', import.meta.url)).size;
  assert.ok(size < 60 * 1024, `policy.json is ${size} bytes`);
  for (const k of Object.keys(DEFAULT_W)) assert.equal(typeof HARD_W[k], 'number', k);
  const hardVsEasy = levelRate('hard', 'easy', 600, 1);
  const medVsEasy = levelRate('medium', 'easy', 600, 1);
  const hardVsMed = levelRate('hard', 'medium', 600, 5000);
  // A third of the games is a fair share at a three-player table.
  assert.ok(hardVsEasy > medVsEasy, `hard ${hardVsEasy} vs medium ${medVsEasy} against easy`);
  assert.ok(medVsEasy > 0.36, `medium vs easy ${medVsEasy}`);
  assert.ok(hardVsMed > 0.34, `hard vs medium ${hardVsMed}`);
  assert.ok(chooseMove(game.view(start(), A), A, HARD_W, R(), 0));
});
