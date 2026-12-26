import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { cardPoints, ROUND_PAUSE_MS, playableCards } from './index.js';
import { botMove, chooseMove, HARD_W, DEFAULT_W } from './bot.js';
import { makeDeck } from '../cards/deck.js';

const A = 'a', B = 'b', C = 'c', D = 'd', E = 'e';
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
const clone = (s) => JSON.parse(JSON.stringify(s));
const ap = (s, p, m, now = 2000, seed = 3) => game.apply(s, p, m, { rng: mulberry32(seed), now });
// Build a controlled state: hands, top card, suit in force.
function rig(players, hands, top, { suit, stock, options } = {}) {
  const s = start(players, options);
  for (const p of players) s.hands[p] = hands[p].slice();
  s.discard = [top];
  s.suit = suit || top.slice(-1);
  const used = new Set([top, ...Object.values(s.hands).flat()]);
  s.stock = stock || makeDeck().filter((c) => !used.has(c));
  s.turn = players[0];
  return s;
}

test('setup: deal sizes, defaults, one deck, starter card not an 8', () => {
  for (let n = 2; n <= 5; n++) {
    for (let seed = 1; seed < 40; seed++) {
      const ids = [A, B, C, D, E].slice(0, n);
      const s = start(ids, {}, seed);
      const per = n === 5 ? 5 : 7;
      for (const p of ids) assert.equal(s.hands[p].length, per);
      const all = [...Object.values(s.hands).flat(), ...s.stock, ...s.discard];
      assert.equal(all.length, 52);
      assert.equal(new Set(all).size, 52);
      assert.notEqual(s.discard[0].slice(0, -1), '8');
      assert.equal(s.suit, s.discard[0].slice(-1));
    }
  }
  const s = start();
  assert.deepEqual(s.options, { rounds: 1, turnTime: 15, power: 1, drawUntil: 0, stack: 1 });
  assert.equal(game.deadline(s), 1000 + 15000);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.result(s), null);
  assert.throws(() => start([A, B], { rounds: 2 }));
  assert.throws(() => start([A, B], { turnTime: 20 }));
  assert.throws(() => start([A, B], { power: 2 }));
  assert.throws(() => game.setup({ players: [A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, B, C, D, E, 'f'], options: {}, now: 0 }));
  assert.equal(start([A, B], { rounds: 3, turnTime: 30, power: 0, drawUntil: 1 }).options.drawUntil, 1);
});

test('matching: suit or rank, 8 wild with a named suit', () => {
  const s = rig([A, B], { [A]: ['3S', '5H', '9D', '8C'], [B]: ['2C', '4C'] }, '5S');
  assert.equal(game.validate(s, A, { type: 'play', card: '3S' }), null);
  assert.equal(game.validate(s, A, { type: 'play', card: '5H' }), null);
  assert.equal(game.validate(s, A, { type: 'play', card: '9D' }), 'no-match');
  assert.equal(game.validate(s, A, { type: 'play', card: '8C' }), 'need-suit');
  assert.equal(game.validate(s, A, { type: 'play', card: '8C', suit: 'X' }), 'need-suit');
  assert.equal(game.validate(s, A, { type: 'play', card: '8C', suit: 'H' }), null);
  const t = ap(s, A, { type: 'play', card: '8C', suit: 'H' });
  assert.equal(t.suit, 'H');
  assert.equal(t.discard.at(-1), '8C');
  assert.equal(t.turn, B);
  // After an 8 naming hearts, a heart matches and a club does not.
  t.hands[B] = ['2C', '4H', '9D'];
  assert.equal(game.validate(t, B, { type: 'play', card: '2C' }), 'no-match');
  assert.equal(game.validate(t, B, { type: 'play', card: '4H' }), null);
});

test('draw one: playable drawn card may be played, otherwise the turn passes', () => {
  // Stock top (last element) is the card drawn.
  let s = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C', '4C'] }, '5S', { stock: ['7C', '6S'] });
  assert.equal(game.validate(s, A, { type: 'pass' }), 'draw-first');
  s = ap(s, A, { type: 'draw' });
  assert.equal(s.turn, A);
  assert.equal(s.drew, true);
  assert.equal(s.drawnCard, '6S');
  assert.equal(game.validate(s, A, { type: 'draw' }), 'already-drew');
  assert.equal(game.validate(s, A, { type: 'play', card: '9D' }), 'only-drawn-card');
  assert.equal(game.validate(s, A, { type: 'play', card: '6S' }), null);
  const passed = ap(s, A, { type: 'pass' });
  assert.equal(passed.turn, B);
  assert.equal(passed.hands[A].length, 3);
  // Unplayable draw ends the turn at once.
  let u = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C', '4C'] }, '5S', { stock: ['7C', '6D'] });
  u = ap(u, A, { type: 'draw' });
  assert.equal(u.turn, B);
  assert.equal(u.hands[A].length, 3);
  assert.equal(u.lastMove.type, 'draw');
});

test('draw until playable', () => {
  let s = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C'] }, '5S', { stock: ['3S', '7C', '7D', '6H'], options: { drawUntil: 1 } });
  s.options.drawUntil = 1;
  s = ap(s, A, { type: 'draw' });
  assert.equal(s.hands[A].length, 6);
  assert.equal(s.drawnCard, '3S');
  assert.equal(s.lastMove.count, 4);
});

test('power cards: 2 draws two and stacks, Q skips, A reverses', () => {
  let s = rig([A, B, C], { [A]: ['2S', '9D'], [B]: ['2H', '3C', '4C'], [C]: ['5C', '6C'] }, '5S');
  s = ap(s, A, { type: 'play', card: '2S' });
  assert.equal(s.pending, 2);
  assert.equal(s.turn, B);
  assert.equal(game.validate(s, B, { type: 'play', card: '3C' }), 'must-draw-or-stack');
  assert.equal(game.validate(s, B, { type: 'pass' }), 'must-draw-or-stack');
  const stacked = ap(s, B, { type: 'play', card: '2H' });
  assert.equal(stacked.pending, 4);
  assert.equal(stacked.turn, C);
  const took = ap(stacked, C, { type: 'draw' });
  assert.equal(took.hands[C].length, 6);
  assert.equal(took.pending, 0);
  assert.equal(took.turn, A);
  // Queen skips the next player.
  let q = rig([A, B, C], { [A]: ['QS', '9D'], [B]: ['3C'], [C]: ['5C'] }, '5S');
  q = ap(q, A, { type: 'play', card: 'QS' });
  assert.equal(q.turn, C);
  // Ace reverses (3 players), skips in a 2-player game.
  let a = rig([A, B, C], { [A]: ['AS', '9D'], [B]: ['3C'], [C]: ['5C'] }, '5S');
  a = ap(a, A, { type: 'play', card: 'AS' });
  assert.equal(a.dir, -1);
  assert.equal(a.turn, C);
  let a2 = rig([A, B], { [A]: ['AS', '9D'], [B]: ['3C'] }, '5S');
  a2 = ap(a2, A, { type: 'play', card: 'AS' });
  assert.equal(a2.turn, A);
});

test('power cards off: 2, Q, A are plain cards', () => {
  let s = rig([A, B, C], { [A]: ['2S', 'QS', 'AS', '9D'], [B]: ['3C'], [C]: ['5C'] }, '5S', { options: { power: 0 } });
  s.options.power = 0;
  s = ap(s, A, { type: 'play', card: '2S' });
  assert.equal(s.pending, 0);
  assert.equal(s.turn, B);
});

test('round win scores the cards left; match over with rounds=1', () => {
  let s = rig([A, B, C], { [A]: ['3S'], [B]: ['8D', 'KH', 'AC', '7C'], [C]: ['10S', '2H'] }, '5S');
  s = ap(s, A, { type: 'play', card: '3S' });
  assert.equal(s.phase, 'over');
  assert.equal(s.roundWinner, A);
  assert.equal(s.scores[A], 50 + 10 + 1 + 7 + 10 + 2);
  const r = game.result(s);
  assert.deepEqual(r.winners, [A]);
  assert.equal(r.draw, false);
  assert.equal(game.deadline(s), null);
  assert.equal(cardPoints('8H'), 50);
  assert.equal(cardPoints('QD'), 12 - 2);
  assert.equal(cardPoints('AD'), 1);
  assert.equal(cardPoints('9D'), 9);
  assert.equal(game.validate(s, B, { type: 'draw' }), 'game-over');
});

test('three rounds: between phase, starter rotates, totals decide', () => {
  let s = start([A, B], { rounds: 3 });
  s = rig([A, B], { [A]: ['3S'], [B]: ['KH'] }, '5S', { options: { rounds: 3 } });
  s.options.rounds = 3;
  s = ap(s, A, { type: 'play', card: '3S' }, 5000);
  assert.equal(s.phase, 'between');
  assert.equal(game.deadline(s), 5000 + ROUND_PAUSE_MS);
  assert.equal(game.validate(s, B, { type: 'draw' }), 'round-over');
  assert.deepEqual(game.actors(s), []);
  const v = game.view(s, B);
  assert.deepEqual(v.reveal, { [A]: [], [B]: ['KH'] });
  s = game.onDeadline(s, { rng: R(9), now: 20000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.round, 2);
  assert.equal(s.turn, B);
  assert.equal(s.hands[A].length, 7);
  assert.equal(game.view(s, A).reveal, null);
  // Finish rounds 2 and 3 with A winning again, then the match ends.
  for (let r = 2; r <= 3; r++) {
    const winner = s.turn;
    s.hands[winner] = [s.hands[winner].find((c) => game.validate({ ...s, hands: { ...s.hands, [winner]: [c] } }, winner, { type: 'play', card: c, suit: 'S' }) === null) || null];
    if (!s.hands[winner][0]) { s.hands[winner] = ['3S']; s.discard = ['5S']; s.suit = 'S'; }
    s = ap(s, winner, s.hands[winner][0].startsWith('8') ? { type: 'play', card: s.hands[winner][0], suit: 'S' } : { type: 'play', card: s.hands[winner][0] });
    if (r < 3) s = game.onDeadline(s, { rng: R(r), now: 30000 * r });
  }
  assert.equal(s.phase, 'over');
  assert.ok(s.winner === A || s.winner === B || s.draw);
});

test('hidden information: others hands and stock order never in views', () => {
  const s = start([A, B, C], {}, 7);
  const secret = JSON.stringify(s.hands[B]);
  for (const viewer of [A, B, C, null]) {
    const v = game.view(s, viewer);
    const json = JSON.stringify(v);
    assert.equal(v.counts[A], 7);
    assert.equal(v.stockCount, s.stock.length);
    for (const other of [A, B, C]) {
      if (other === viewer) continue;
      for (const card of s.hands[other]) {
        // a card may legitimately appear as the top card; otherwise it must not appear anywhere
        if (card === v.top) continue;
        assert.ok(!json.includes(`"${card}"`), `${viewer} sees ${card} of ${other}`);
      }
    }
    for (const card of s.stock) if (card !== v.top) assert.ok(!json.includes(`"${card}"`), 'stock card leaked');
    assert.ok(!('stock' in v) && !('hands' in v));
  }
  assert.equal(game.view(s, null).hand, null);
  assert.deepEqual(game.view(s, B).hand, s.hands[B]);
  assert.equal(secret, JSON.stringify(s.hands[B]));
  // The drawn card is only shown to the player who drew it.
  let t = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C', '4C'] }, '5S', { stock: ['7C', '6S'] });
  t = ap(t, A, { type: 'draw' });
  assert.equal(game.view(t, A).drawnCard, '6S');
  assert.equal(game.view(t, B).drawnCard, null);
  assert.ok(!JSON.stringify(game.view(t, B)).includes('6S'));
  assert.equal(game.view(t, B).drew, true);
  assert.deepEqual(game.view(t, A).playable, ['6S']);
  assert.deepEqual(game.view(t, B).playable, []);
});

test('hostile input is rejected', () => {
  const s = rig([A, B], { [A]: ['3S', '8C'], [B]: ['2C'] }, '5S');
  const bad = [
    null, undefined, 5, 'play', [], {}, { type: 'x' }, { type: 'play' }, { type: 'play', card: 5 }, { type: 'play', card: 'JK' },
    { type: 'play', card: 'ZZ' }, { type: 'play', card: '3S', extra: 1 }, { type: 'play', card: '3S', suit: 'H' },
    { type: 'draw', card: '3S' }, { type: 'pass', x: 1 }, { type: 'play', card: ['3S'] }, { type: 'play', card: '8C', suit: ['H'] },
    { type: 'play', card: '9H' }, { type: 'play', card: '2C' },
  ];
  for (const m of bad) assert.ok(game.validate(s, A, m), JSON.stringify(m));
  assert.equal(game.validate(s, B, { type: 'draw' }), 'not-your-turn');
  assert.equal(game.validate(s, 'zed', { type: 'draw' }), 'not-a-player');
  assert.throws(() => ap(s, A, { type: 'play', card: '9H' }));
  assert.throws(() => ap(s, B, { type: 'draw' }));
});

test('purity: apply never mutates the input and state stays JSON', () => {
  let s = start([A, B, C], {}, 11);
  const rng = R(21);
  for (let i = 0; i < 80 && s.phase === 'play'; i++) {
    const before = JSON.stringify(s);
    const id = s.turn;
    const v = game.view(s, id);
    const b = botMove(v, id, 'medium', rng);
    const n = game.apply(s, id, b.move, { rng, now: 2000 + i });
    assert.equal(JSON.stringify(s), before);
    assert.deepEqual(JSON.parse(JSON.stringify(n)), n);
    const vb = JSON.stringify(v);
    game.view(n, id);
    assert.equal(JSON.stringify(v), vb);
    s = n;
  }
});

test('stock runs out: discard pile is reshuffled under the top card', () => {
  let s = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C'] }, '5S', { stock: [] });
  s.discard = ['3H', '4H', '6C', '7C', '5S'];
  s = ap(s, A, { type: 'draw' });
  assert.equal(s.discard.length, 1);
  assert.equal(s.discard[0], '5S');
  assert.equal(s.hands[A].length + s.stock.length, 2 + 4);
  const all = [...s.hands[A], ...s.hands[B], ...s.stock, ...s.discard];
  assert.equal(new Set(all).size, all.length);
});

test('nothing to draw: pass is allowed, a full stall ends the round fairly', () => {
  let s = rig([A, B], { [A]: ['9D', 'KD', 'QD'], [B]: ['2C', '4C'] }, '5S', { stock: [] });
  assert.equal(game.validate(s, A, { type: 'draw' }), 'nothing-to-draw');
  assert.equal(game.validate(s, A, { type: 'pass' }), null);
  assert.equal(game.view(s, A).canPass, true);
  assert.equal(game.view(s, A).canDraw, false);
  s = ap(s, A, { type: 'pass' });
  s = ap(s, B, { type: 'pass' });
  assert.equal(s.phase, 'over');
  assert.equal(s.roundWinner, B);
  assert.equal(s.blocked, true);
});

test('timers: timeout draws (or takes the penalty); between phase starts the next round', () => {
  let s = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C', '4C'] }, '5S', { stock: ['7C', '6S', '4D'] });
  s.deadline = 16000;
  assert.equal(game.deadline(s), 16000);
  const t = game.onDeadline(s, { rng: R(), now: 16000 });
  assert.equal(t.turn, B);
  assert.equal(t.hands[A].length, 3);
  assert.equal(t.lastMove.auto, true);
  assert.equal(t.timeouts[A], 1);
  assert.equal(t.deadline, 16000 + 15000);
  // Penalty pending: timeout takes the penalty.
  let p = rig([A, B, C], { [A]: ['2S', '9D'], [B]: ['3C', '4C'], [C]: ['5C'] }, '5S');
  p = ap(p, A, { type: 'play', card: '2S' });
  const tp = game.onDeadline(p, { rng: R(), now: 30000 });
  assert.equal(tp.hands[B].length, 4);
  assert.equal(tp.pending, 0);
  assert.equal(tp.turn, C);
  // Timeout after drawing a playable card passes the turn.
  let d = rig([A, B], { [A]: ['9D', 'KD'], [B]: ['2C'] }, '5S', { stock: ['6S'] });
  d = ap(d, A, { type: 'draw' });
  const td = game.onDeadline(d, { rng: R(), now: 40000 });
  assert.equal(td.turn, B);
  assert.equal(game.deadline({ ...s, phase: 'over' }), null);
});

test('removePlayer: game goes on with the rest or ends for the last one', () => {
  let s = start([A, B, C], {}, 4);
  const total = (st) => Object.values(st.hands).flat().length + st.stock.length + st.discard.length;
  const lost = s.turn;
  const t = game.removePlayer(s, lost, { rng: R(), now: 3000 });
  assert.equal(t.players.length, 2);
  assert.ok(!t.players.includes(lost));
  assert.notEqual(t.turn, lost);
  assert.equal(t.phase, 'play');
  assert.equal(total(t), 52);
  assert.deepEqual(t.left, [lost]);
  assert.equal(JSON.stringify(s), JSON.stringify(start([A, B, C], {}, 4)));
  // A non-active leaver keeps the turn.
  const other = s.players.find((p) => p !== s.turn);
  assert.equal(game.removePlayer(s, other, { rng: R(), now: 1 }).turn, s.turn);
  // Down to one: that player wins.
  const u = game.removePlayer(t, t.players[0], { rng: R(), now: 3000 });
  assert.equal(u.phase, 'over');
  assert.equal(u.winner, t.players[1]);
  assert.deepEqual(game.result(u).winners, [t.players[1]]);
  assert.equal(game.removePlayer(u, 'nobody', {}), u);
  // Play continues after a removal.
  let g = t;
  for (let i = 0; i < 400 && g.phase === 'play'; i++) {
    const id = g.turn;
    g = game.apply(g, id, botMove(game.view(g, id), id, 'hard', R(i)).move, { rng: R(i), now: 5000 + i });
  }
  assert.equal(g.phase, 'over');
});

test('random self-play always terminates with legal moves, all option mixes', () => {
  const rng = R(77);
  let games = 0;
  for (let n = 2; n <= 5; n++) for (const power of [0, 1]) for (const drawUntil of [0, 1]) for (const stack of [0, 1]) for (let k = 0; k < 4; k++) {
    const ids = [A, B, C, D, E].slice(0, n);
    let s = game.setup({ players: ids, options: { power, drawUntil, stack, rounds: 3 }, rng, now: 0 });
    let steps = 0;
    while (s.phase !== 'over' && steps++ < 30000) {
      if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: steps }); continue; }
      const id = s.turn;
      const v = game.view(s, id);
      const moves = [];
      for (const c of v.playable) moves.push({ type: 'play', card: c, ...(c.startsWith('8') ? { suit: 'SHDC'[Math.floor(rng() * 4)] } : {}) });
      if (v.canDraw) moves.push({ type: 'draw' });
      if (v.canPass) moves.push({ type: 'pass' });
      assert.ok(moves.length, 'a player must always have a move');
      const plays = moves.filter((x) => x.type === 'play');
      const pool = plays.length && rng() < 0.85 ? plays : moves;
      const m = pool[Math.floor(rng() * pool.length)];
      assert.equal(game.validate(s, id, m), null, JSON.stringify(m));
      s = game.apply(s, id, m, { rng, now: steps });
      const all = Object.values(s.hands).flat().length + s.stock.length + s.discard.length;
      assert.equal(all, 52);
    }
    assert.equal(s.phase, 'over');
    games++;
  }
  assert.ok(games > 100);
});

// ---- bot ----
function playMatch(bots, seed, options = {}) {
  const ids = bots.map((_, i) => 'p' + i);
  const rng = mulberry32(seed);
  let s = game.setup({ players: ids, options: { rounds: 1, ...options }, rng, now: 0 });
  for (let i = 0; i < 1500 && s.phase === 'play'; i++) {
    const id = s.turn;
    const v = game.view(s, id);
    const b = bots[ids.indexOf(id)];
    let m;
    if (b === 'random') {
      const mv = [];
      for (const c of v.playable) mv.push({ type: 'play', card: c, ...(c.startsWith('8') ? { suit: 'SHDC'[Math.floor(rng() * 4)] } : {}) });
      if (!mv.length) { if (v.canDraw) mv.push({ type: 'draw' }); if (v.canPass) mv.push({ type: 'pass' }); }
      m = mv[Math.floor(rng() * mv.length)];
    } else m = botMove(v, id, b, rng).move;
    s = game.apply(s, id, m, { rng, now: i });
  }
  return s.roundWinner ? ids.indexOf(s.roundWinner) : -1;
}

test('bot: only ever plays legal moves, think times human-like, uses only its view', () => {
  const rng = R(5);
  for (const diff of ['easy', 'medium', 'hard']) {
    let s = game.setup({ players: [A, B, C], options: {}, rng, now: 0 });
    for (let i = 0; i < 300 && s.phase === 'play'; i++) {
      const id = s.turn;
      const v = game.view(s, id);
      const b = botMove(v, id, diff, rng);
      assert.equal(game.validate(s, id, b.move), null, diff + JSON.stringify(b.move));
      assert.ok(b.thinkMs >= 400 && b.thinkMs <= 2500);
      s = game.apply(s, id, b.move, { rng, now: i });
    }
  }
  const s = start();
  assert.equal(botMove(game.view(s, B), B, 'hard', R()), null);
  assert.equal(botMove(null, A, 'hard', R()), null);
});

test('bot: strategic preferences', () => {
  // Holds the 8 and sheds a high card instead.
  let s = rig([A, B], { [A]: ['8D', 'KS', '3S', '9H'], [B]: ['2C', '4C', '5C', '6C'] }, '5S');
  let m = botMove(game.view(s, A), A, 'hard', R()).move;
  assert.equal(m.card, 'KS');
  // Names the suit it holds most of.
  s = rig([A, B], { [A]: ['8D', '3H', '4H', '9H', 'KC'], [B]: ['2S'] }, '5S');
  s.hands[A] = ['8D', '3H', '4H', '9H'];
  s.discard = ['5S']; s.suit = 'S';
  const v = game.view(s, A);
  v.playable = ['8D'];
  const mv = chooseMove(v, A, HARD_W, R());
  assert.deepEqual(mv, { type: 'play', card: '8D', suit: 'H' });
  // Wins on its last card.
  s = rig([A, B], { [A]: ['8D'], [B]: ['2C'] }, '5S');
  assert.equal(botMove(game.view(s, A), A, 'hard', R()).move.card, '8D');
  // Punishes a next player who is nearly out.
  s = rig([A, B, C], { [A]: ['2S', '9S', 'KS', 'QH'], [B]: ['3C'], [C]: ['5C', '6C', '7C'] }, '5S');
  m = botMove(game.view(s, A), A, 'hard', R()).move;
  assert.equal(m.card, '2S');
  // Faced with a penalty, stacks a 2 it holds.
  s = rig([A, B], { [A]: ['2S', '9S'], [B]: ['2C', '4C'] }, '2H');
  s.pending = 2;
  assert.equal(botMove(game.view(s, A), A, 'hard', R()).move.card, '2S');
});

test('bot quality: hard beats random heads-up by more than 60 percent', () => {
  for (const options of [{}, { power: 0 }, { drawUntil: 1 }]) {
    let wins = 0, n = 0;
    for (let g = 0; g < 600; g++) {
      const seat = g % 2;
      const w = playMatch(seat ? ['random', 'hard'] : ['hard', 'random'], 100 + g, options);
      if (w >= 0) { n++; if (w === seat) wins++; }
    }
    const rate = wins / n;
    console.log('hard vs random', JSON.stringify(options), rate.toFixed(3));
    assert.ok(rate > 0.6, `${rate}`);
  }
});

test('bot quality: hard beats medium and easy', () => {
  for (const other of ['easy', 'medium']) {
    let wins = 0, n = 0;
    for (let g = 0; g < 600; g++) {
      const seat = g % 2;
      const w = playMatch(seat ? [other, 'hard'] : ['hard', other], 5000 + g);
      if (w >= 0) { n++; if (w === seat) wins++; }
    }
    console.log('hard vs', other, (wins / n).toFixed(3));
    assert.ok(wins / n > 0.5, other);
  }
});

test('bot speed under 50 ms per move and policy size', () => {
  const rng = R(8);
  let worst = 0, moves = 0;
  let s = game.setup({ players: [A, B, C, D, E], options: { rounds: 3 }, rng, now: 0 });
  for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
    if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: i }); continue; }
    const id = s.turn;
    const t0 = performance.now();
    const b = botMove(game.view(s, id), id, 'hard', rng);
    worst = Math.max(worst, performance.now() - t0);
    moves++;
    s = game.apply(s, id, b.move, { rng, now: i });
  }
  assert.ok(moves > 50);
  assert.ok(worst < 50, `worst ${worst}`);
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60 * 1024);
  assert.ok(HARD_W && DEFAULT_W);
});

test('playableCards helper', () => {
  assert.deepEqual(playableCards(['3S', '9D', '8H'], { top: '5S', suit: 'S' }).sort(), ['3S', '8H']);
  assert.deepEqual(playableCards(['2S', '9D'], { top: '2H', suit: 'H', pending: 2 }), ['2S']);
});

test('option stack=0: a pending draw-two cannot be passed on with another 2', () => {
  assert.equal(start().options.stack, 1);
  let s = rig([A, B, C], { [A]: ['2S', '9D'], [B]: ['2H', '3C', '4C'], [C]: ['5C', '6C'] }, '5S');
  s.options.stack = 0;
  s = ap(s, A, { type: 'play', card: '2S' });
  assert.equal(s.pending, 2);
  assert.equal(game.validate(s, B, { type: 'play', card: '2H' }), 'must-draw');
  assert.equal(game.validate(s, B, { type: 'pass' }), 'must-draw');
  assert.deepEqual(game.view(s, B).playable, []);
  assert.equal(game.view(s, B).canDraw, true);
  const took = ap(s, B, { type: 'draw' });
  assert.equal(took.hands[B].length, 5);
  assert.equal(took.turn, C);
  // a bot facing a pending draw with stacking off draws
  const b = botMove(game.view(s, B), B, 'hard', R(3));
  assert.equal(game.validate(s, B, b.move), null);
  // stacking off and a 2 with no pending: still an ordinary match
  assert.deepEqual(playableCards(['2H', '9C'], { top: '5H', suit: 'H', stack: 0 }), ['2H']);
  assert.throws(() => start([A, B], { stack: 2 }));
});
