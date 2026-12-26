import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, { legalCards, highIndex, autoCard, TRICK_MS, ROUND_MS, MAX_TRICKS } from './index.js';
import { botMove, chooseCard, legalFor } from './bot.js';
import { makeDeck, sortCards } from '../cards/deck.js';

const P4 = ['a', 'b', 'c', 'd'];
const ids = n => ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n);
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const start = (opts = {}, seed = 1, players = P4) => rules.setup({ players, options: opts, rng: seeded(seed), now: 0 });
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const ctx = (now = 0) => ({ rng: seeded(99), now });
const play = (s, id, card, now = 0) => {
  const err = rules.validate(s, id, { type: 'play', card });
  assert.equal(err, null, `${id} plays ${card}: ${err}`);
  return rules.apply(s, id, { type: 'play', card }, ctx(now));
};

// A hand-made position: given hands (others empty), `leader` to lead, not the opening trick.
function position(hands, leader, { players = P4, first = false, extra = {} } = {}) {
  const s = start({}, 1, players);
  const h = {};
  for (const id of players) h[id] = sortCards(hands[id] || []);
  const n = players.length;
  const at = players.indexOf(leader);
  const seats = [];
  for (let k = 0; k < n; k++) { const p = players[(at + k) % n]; if (h[p].length) seats.push(p); }
  const out = players.filter(p => !h[p].length);
  return { ...s, hands: h, out, leader, turn: leader, trick: [], trickSeats: seats, first, tricksPlayed: first ? 0 : 1, resolved: null, gone: [], ...extra };
}

// Every view: only the viewer's own hand is private; everything else is the same for every seat
// and for spectators, and every card it names is the viewer's own or was seen by the whole table.
function assertHidden(s) {
  const views = [...s.players, null].map(v => [v, rules.view(s, v)]);
  const strip = v => { const { hand, legal, known, ...rest } = v; return rest; };
  const spectator = rules.view(s, null);
  assert.equal(spectator.hand, null);
  assert.deepEqual(spectator.legal, []);
  for (const [viewer, v] of views) {
    assert.deepEqual(strip(v), strip(spectator), 'public part identical for every viewer');
    const json = JSON.stringify(v);
    assert.ok(!json.includes('"hands"'), 'no raw hands');
    const known = Object.values(v.known).flat();
    const lastCards = v.lastTrick ? v.lastTrick.cards.map(t => t.c) : [];
    const shown = new Set([...(v.hand || []), ...v.trick.map(t => t.c), ...v.gone, ...known, ...lastCards]);
    const visible = (json.match(/"(10|[2-9JQKA])[SHDC]"/g) || []).map(x => x.slice(1, -1));
    for (const c of visible) assert.ok(shown.has(c), `only public cards and own hand in the view (${c})`);
    if (viewer) assert.deepEqual(v.hand, s.hands[viewer]);
    for (const p of s.players) {
      // A known card really is in that hand (it was picked up in front of everyone).
      for (const c of v.known[p]) assert.ok(s.hands[p].includes(c));
      if (p === viewer) assert.deepEqual(v.known[p], []);
      assert.equal(v.handCounts[p], s.hands[p].length);
    }
  }
}

// Plays a whole game with bots. `diff(id)` picks the difficulty.
function playGame(seed, diff, { check = false, opts = { rounds: 3 }, players = P4, onStep } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players, options: opts, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over') {
    if (check) assertHidden(s);
    if (onStep) s = onStep(s, steps) || s;
    if (s.phase === 'over') break;
    if (s.phase !== 'play') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = rules.actors(s)[0];
    const b = botMove(rules.view(s, id), id, diff(id), rng);
    assert.ok(b, 'bot moves on its turn');
    assert.equal(rules.validate(s, id, b.move), null, `bot move legal: ${JSON.stringify(b.move)}`);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    if (++steps > 20000) throw new Error('runaway');
  }
  return s;
}

test('setup: whole deck dealt, sizes for 3 to 6 players, options clamped, deterministic', () => {
  const sizes = { 3: [18, 17, 17], 4: [13, 13, 13, 13], 5: [11, 11, 10, 10, 10], 6: [9, 9, 9, 9, 8, 8] };
  for (let n = 3; n <= 6; n++) {
    for (let seed = 1; seed < 12; seed++) {
      const s = start({}, seed, ids(n));
      const all = s.players.flatMap(id => s.hands[id]);
      assert.deepEqual([...all].sort(), makeDeck().sort());
      assert.deepEqual(s.players.map(id => s.hands[id].length).sort((x, y) => y - x), sizes[n]);
      // Left of the dealer gets the first card, so the larger hands start there.
      assert.equal(s.hands[s.players[(s.dealer + 1) % n]].length, sizes[n][0]);
      assert.ok(s.hands[s.turn].includes('AS'), 'ace of spades holder leads');
      assert.deepEqual(rules.view(s, s.turn).legal, ['AS']);
      assert.deepEqual(s.trickSeats.length, n);
    }
  }
  const s = start();
  assert.equal(s.rounds, 3); assert.equal(s.turnMs, 30000); assert.equal(s.phase, 'play');
  assert.equal(start({ rounds: 5, turnSeconds: 15 }).rounds, 5);
  assert.equal(start({ rounds: 1 }).rounds, 1);
  assert.equal(start({ rounds: 4, turnSeconds: '15' }).turnMs, 30000);
  assert.equal(start({ rounds: { valueOf: () => 5 } }).rounds, 3);
  assert.equal(start(null).rounds, 3);
  assert.deepEqual(start({}, 9), start({}, 9));
  assert.notDeepEqual(start({}, 9).hands, start({}, 10).hands);
  assert.throws(() => start({}, 1, ['a', 'b']));
  assert.throws(() => start({}, 1, ['a', 'a', 'b']));
  assert.throws(() => rules.setup({ players: 'abc', options: {}, rng: seeded(), now: 0 }));
  // Seven given: only six seats are used.
  assert.equal(rules.setup({ players: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], options: {}, rng: seeded(), now: 0 }).players.length, 6);
});

test('legal cards: ace of spades opens, follow suit when you can, otherwise anything', () => {
  const hand = ['3H', '9H', 'AS', '2C'];
  assert.deepEqual(legalCards(hand, [], true), ['AS']);
  assert.deepEqual(legalCards(hand, [], false), hand);
  assert.deepEqual(legalCards(['3H'], [], true), ['3H'], 'opening lead without the ace: anything');
  assert.deepEqual(legalCards(hand, [{ p: 'x', c: 'KH' }]), ['3H', '9H']);
  assert.deepEqual(legalCards(hand, [{ p: 'x', c: 'KD' }]), hand, 'void: any card is a thulla');
  assert.equal(highIndex([{ p: 'a', c: '5H' }, { p: 'b', c: 'KH' }, { p: 'c', c: 'AS' }]), 1);
  assert.equal(highIndex([{ p: 'a', c: '5H' }, { p: 'b', c: 'KH' }], ['b']), 0, 'skip players who left');
  assert.equal(autoCard(['3H', '9H', 'KD'], [{ p: 'x', c: '5H' }]), '3H', 'timeout follows low');
  assert.equal(autoCard(['3C', 'QD', '9S'], [{ p: 'x', c: '5H' }]), 'QD', 'timeout cuts with the highest card');
  assert.equal(autoCard(['3C', 'QD', 'AS'], [], true), 'AS');
  assert.equal(autoCard(['3C', 'QD', '9S'], []), '3C');
});

test('validate: hostile input, turn order, follow suit, the opening ace', () => {
  const s = deepFreeze(start());
  const id = s.turn;
  const other = P4.find(x => x !== id);
  const bad = [null, 5, 'play', [], {}, { type: 'play' }, { type: 'play', card: 5 }, { type: 'play', card: ['AS'] },
    { type: 'play', card: 'AS', x: 1 }, { type: 'nope', card: 'AS' }, { type: '__proto__' }, { type: 'play', card: 'JK' },
    { type: 'play', card: 'ZZ' }, { type: 'play', card: 'as' }, { type: 'play', card: '1S' }, { type: 'play', card: { toString: () => 'AS' } },
    Object.create({ type: 'play', card: 'AS' }), { card: 'AS' }];
  for (const m of bad) assert.equal(typeof rules.validate(s, id, m), 'string', JSON.stringify(m));
  assert.equal(rules.validate(s, id, { type: 'play', card: 'ZZ' }), 'bad-card');
  assert.equal(rules.validate(s, other, { type: 'play', card: s.hands[other][0] }), 'not-your-turn');
  assert.equal(rules.validate(s, 'zz', { type: 'play', card: 'AS' }), 'not-a-player');
  assert.equal(rules.validate(s, null, { type: 'play', card: 'AS' }), 'not-a-player');
  assert.equal(rules.validate(s, '__proto__', { type: 'play', card: 'AS' }), 'not-a-player');
  const notAce = s.hands[id].find(c => c !== 'AS');
  assert.equal(rules.validate(s, id, { type: 'play', card: notAce }), 'must-lead-ace-spades');
  const notMine = s.hands[other][0];
  assert.equal(rules.validate(s, id, { type: 'play', card: notMine }), 'not-in-hand');
  assert.equal(rules.validate(s, id, { type: 'play', card: 'AS' }), null);
  // Follow suit is enforced.
  let p = position({ a: ['5H', '2C'], b: ['KH', '3C'], c: ['2S', '4D'], d: ['9H'] }, 'a');
  p = play(p, 'a', '5H');
  assert.equal(rules.validate(p, 'b', { type: 'play', card: '3C' }), 'must-follow-suit');
  assert.deepEqual(rules.view(p, 'b').legal, ['KH']);
  assert.deepEqual(rules.view(p, 'a').legal, [], 'not your turn: nothing legal');
  assert.equal(rules.validate(p, 'a', { type: 'play', card: '2C' }), 'not-your-turn');
});

test('complete trick: cards set aside, highest of the led suit leads next', () => {
  let s = position({ a: ['5H', '2C'], b: ['KH', '3C'], c: ['9H', '4D'], d: ['2H', '5D'] }, 'a');
  s = play(s, 'a', '5H', 10);
  assert.equal(s.turn, 'b'); assert.equal(s.deadlineAt, 10 + s.turnMs);
  s = play(s, 'b', 'KH'); s = play(s, 'c', '9H'); s = play(s, 'd', '2H', 20);
  assert.equal(s.phase, 'trick'); assert.deepEqual(s.resolved, { kind: 'clear', to: 'b', by: null });
  assert.equal(s.deadlineAt, 20 + TRICK_MS); assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.validate(s, 'b', { type: 'play', card: '3C' }), 'wrong-phase');
  s = rules.onDeadline(s, ctx(30));
  assert.deepEqual([...s.gone].sort(), ['2H', '5H', '9H', 'KH']);
  assert.equal(s.phase, 'play'); assert.equal(s.turn, 'b'); assert.equal(s.leader, 'b');
  assert.deepEqual(s.trickSeats, ['b', 'c', 'd', 'a']);
  assert.equal(s.lastTrick.kind, 'clear');
  assert.equal(s.tricksPlayed, 2);
});

test('thulla: the trick stops and the highest of the led suit picks everything up', () => {
  let s = position({ a: ['5H', '2C', '7C'], b: ['KH', '3C'], c: ['2S', '4D'], d: ['9H', 'AH'] }, 'a');
  s = play(s, 'a', '5H'); s = play(s, 'b', 'KH'); s = play(s, 'c', '2S');
  assert.equal(s.phase, 'trick', 'd never plays');
  assert.deepEqual(s.resolved, { kind: 'thulla', to: 'b', by: 'c' });
  s = rules.onDeadline(s, ctx());
  assert.deepEqual(s.hands.b, sortCards(['3C', '5H', 'KH', '2S']));
  assert.deepEqual(s.hands.d, ['9H', 'AH']);
  assert.deepEqual(s.gone, []);
  assert.equal(s.turn, 'b', 'the picker leads');
  assert.deepEqual(s.voids.c, ['H'], 'everyone saw c has no hearts');
  assert.deepEqual(s.known.b, sortCards(['5H', 'KH', '2S']));
  const v = rules.view(s, 'd');
  assert.deepEqual(v.known.b, sortCards(['5H', 'KH', '2S']));
  assert.deepEqual(v.lastTrick, { cards: [{ p: 'a', c: '5H' }, { p: 'b', c: 'KH' }, { p: 'c', c: '2S' }], kind: 'thulla', to: 'b', by: 'c' });
  // A known card leaves the known list when played.
  s = play(s, 'b', 'KH');
  assert.deepEqual(s.known.b, sortCards(['5H', '2S']));
  // Picking up hearts clears a public heart void.
  let t = position({ a: ['5D'], b: ['2C', 'KC'], c: ['3D', '4D'] }, 'a', { players: ['a', 'b', 'c'], extra: { voids: { a: [], b: ['D'], c: [] } } });
  t = play(t, 'a', '5D'); t = play(t, 'b', 'KC');
  t = rules.onDeadline(t, ctx());
  assert.deepEqual(t.hands.a, ['KC', '5D']);
  assert.deepEqual(t.voids.b, ['D']);
});

test('thulla on the first follow: the leader takes back their own card', () => {
  let s = position({ a: ['5H', '2C'], b: ['3C'], c: ['9H'] }, 'a', { players: ['a', 'b', 'c'] });
  s = play(s, 'a', '5H'); s = play(s, 'b', '3C');
  s = rules.onDeadline(s, ctx());
  assert.deepEqual(s.hands.a, sortCards(['2C', '5H', '3C']));
  assert.ok(s.out.includes('b'), 'b cut with the last card and is safe');
  assert.equal(s.turn, 'a');
});

test('safe players, lead passes on, and the Gadha', () => {
  // b wins a complete trick with the last card: b is safe and the lead goes to c.
  let s = position({ a: ['5H', '2C'], b: ['KH'], c: ['9H', '4D'], d: ['2H', '5D'] }, 'a');
  s = play(s, 'a', '5H'); s = play(s, 'b', 'KH'); s = play(s, 'c', '9H'); s = play(s, 'd', '2H');
  s = rules.onDeadline(s, ctx());
  assert.deepEqual(s.out, ['b']); assert.equal(s.turn, 'c'); assert.deepEqual(s.trickSeats, ['c', 'd', 'a']);
  assert.equal(rules.validate(s, 'b', { type: 'play', card: '5H' }), 'already-safe');
  // c leads 4D, d follows 5D, a cuts 2C: d picks up; c is out.
  s = play(s, 'c', '4D'); s = play(s, 'd', '5D'); s = play(s, 'a', '2C');
  s = rules.onDeadline(s, ctx(50));
  assert.deepEqual(s.out, ['b', 'c', 'a'], 'c went out first in play order, then a');
  assert.equal(s.phase, 'roundEnd'); assert.equal(s.deadlineAt, 50 + ROUND_MS);
  assert.deepEqual(s.history.at(-1), { round: 1, gadha: 'd', order: ['b', 'c', 'a'] });
  assert.equal(s.gadha.d, 1);
  assert.deepEqual(rules.view(s, null).scores, { a: 1, b: 1, c: 1, d: 0 });
});

test('a player who empties their hand can still be made to pick up', () => {
  let s = position({ a: ['KH'], b: ['5H', '3H'], c: ['2C', '4C'] }, 'a', { players: ['a', 'b', 'c'] });
  s = play(s, 'a', 'KH'); s = play(s, 'b', '5H'); s = play(s, 'c', '2C');
  s = rules.onDeadline(s, ctx());
  assert.deepEqual(s.hands.a, sortCards(['KH', '5H', '2C']));
  assert.deepEqual(s.out, []);
  assert.equal(s.turn, 'a');
});

test('last two go out on the same trick: no Gadha that round', () => {
  let s = position({ a: ['KH'], b: ['5H'] }, 'a', { players: ['a', 'b', 'c'] });
  s = play(s, 'a', 'KH'); s = play(s, 'b', '5H');
  s = rules.onDeadline(s, ctx());
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.history.at(-1).gadha, null);
  assert.deepEqual(s.gadha, { a: 0, b: 0, c: 0 });
});

test('safety net: a very long round ends, most cards is the Gadha', () => {
  let s = position({ a: ['5H', '2C'], b: ['KH', '3C', '4C', '6C'], c: ['9H', '4D'], d: ['2H', '5D'] }, 'a', { extra: { tricksPlayed: MAX_TRICKS - 1 } });
  s = play(s, 'a', '5H'); s = play(s, 'b', 'KH'); s = play(s, 'c', '9H'); s = play(s, 'd', '2H');
  s = rules.onDeadline(s, ctx());
  assert.equal(s.phase, 'roundEnd'); assert.equal(s.history.at(-1).gadha, 'b');
});

test('timers: a turn that runs out plays a legal card; pauses between tricks and rounds', () => {
  let s = start({ turnSeconds: 15 });
  assert.equal(rules.deadline(s), 15000);
  const leader = s.turn;
  s = rules.onDeadline(s, ctx(15000));
  assert.deepEqual(s.trick, [{ p: leader, c: 'AS' }]);
  assert.equal(s.deadlineAt, 30000);
  let guard = 0;
  while (s.phase === 'play') {
    const id = s.turn;
    const before = s.hands[id];
    const trick = s.trick;
    s = rules.onDeadline(s, ctx(1));
    const played = s.trick.length ? s.trick.at(-1) : null;
    if (played && played.p === id) assert.ok(legalCards(before, trick).includes(played.c));
    if (++guard > 10) break;
  }
  // Run the whole round on timeouts alone.
  while (s.phase !== 'roundEnd' && guard++ < 5000) s = rules.onDeadline(s, ctx(2));
  assert.equal(s.phase, 'roundEnd');
  s = rules.onDeadline(s, ctx(3));
  assert.equal(s.round, 2); assert.equal(s.phase, 'play');
  assert.ok(s.hands[s.turn].includes('AS'));
  assert.equal(s.players.flatMap(id => s.hands[id]).length, 52);
});

test('rounds and scoring: fewest gadha points win, ties shared', () => {
  for (const rounds of [1, 3, 5]) {
    const s = playGame(30 + rounds, () => 'medium', { opts: { rounds } });
    assert.equal(s.history.length, rounds);
    for (const id of P4) assert.equal(s.gadha[id], s.history.filter(h => h.gadha === id).length);
    const r = rules.result(s);
    const min = Math.min(...P4.map(id => s.gadha[id]));
    const top = P4.filter(id => s.gadha[id] === min);
    if (top.length === P4.length) { assert.equal(r.draw, true); assert.deepEqual(r.winners, []); } else { assert.deepEqual(r.winners, top); assert.equal(r.draw, false); }
    for (const id of P4) assert.equal(r.scores[id], rounds - s.gadha[id]);
    assert.equal(rules.deadline(s), null); assert.deepEqual(rules.actors(s), []);
    assert.equal(rules.validate(s, 'a', { type: 'play', card: 'AS' }), 'game-over');
    assert.deepEqual(rules.view(s, 'a').winners, r.winners);
  }
  assert.equal(rules.result(start()), null);
});

test('3 to 6 players: full games, hidden hands in every view at every step', () => {
  for (let n = 3; n <= 6; n++) {
    const s = playGame(100 + n, id => ['easy', 'medium', 'hard', 'random'][id.charCodeAt(0) % 4], { check: true, opts: { rounds: 1 }, players: ids(n) });
    assert.equal(s.phase, 'over');
    const h = s.history[0];
    // Every player is either safe or the Gadha.
    const all = [...h.order, ...(h.gadha ? [h.gadha] : [])];
    assert.deepEqual([...all].sort(), ids(n));
  }
});

test('purity: no mutation, JSON round trip, deterministic replays', () => {
  const rng = seeded(8);
  let s = rules.setup({ players: P4, options: {}, rng, now: 0 });
  for (let i = 0; i < 120 && s.phase !== 'over'; i++) {
    const before = JSON.stringify(s);
    deepFreeze(s);
    const next = rules.onDeadline(s, { rng, now: i });
    assert.equal(JSON.stringify(s), before);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    s = next;
  }
  const a = playGame(77, () => 'hard', { opts: { rounds: 3 } });
  const b = playGame(77, () => 'hard', { opts: { rounds: 3 } });
  assert.deepEqual(a, b);
});

test('removePlayer: on their turn, mid-trick, as the picker, down to the last player', () => {
  // On turn with nothing played yet: their hand leaves play unseen and the next player leads.
  let s = start({ rounds: 3 }, 5);
  const lead = s.turn;
  const hand = s.hands[lead].slice();
  s = rules.removePlayer(s, lead, ctx(100));
  assert.notEqual(s.turn, lead);
  assert.equal(s.removed, hand.length); assert.deepEqual(s.hands[lead], []);
  assert.equal(s.first, false, 'the ace of spades left with that hand');
  assert.equal(rules.validate(s, lead, { type: 'play', card: hand[0] }), 'player-left');
  assert.ok(!s.trickSeats.includes(lead));
  assertHidden(s);
  for (const v of [null, ...P4].map(x => rules.view(s, x))) for (const c of hand) assert.ok(!JSON.stringify(v).includes(`"${c}"`), 'a leaver\'s hand is never shown');
  assert.equal(rules.removePlayer(s, lead, ctx()), s, 'leaving twice changes nothing');
  assert.equal(rules.removePlayer(s, 'zz', ctx()), s);

  // Mid-trick, not their turn: they are skipped.
  let t = position({ a: ['5H', '2C'], b: ['KH', '3C'], c: ['9H', '4D'], d: ['2H', '5D'] }, 'a');
  t = play(t, 'a', '5H');
  t = rules.removePlayer(t, 'c', ctx());
  t = play(t, 'b', 'KH'); t = play(t, 'd', '2H');
  assert.equal(t.phase, 'trick'); assert.equal(t.resolved.to, 'b');
  // Last to play leaves: the trick completes without them.
  let u = position({ a: ['5H', '2C'], b: ['KH', '3C'], c: ['9H', '4D'] }, 'a', { players: ['a', 'b', 'c'] });
  u = play(u, 'a', '5H'); u = play(u, 'b', 'KH');
  u = rules.removePlayer(u, 'c', ctx());
  assert.equal(u.phase, 'trick'); assert.equal(u.resolved.kind, 'clear');

  // The picker leaves during the pause: the cards are set aside and the thulla player leads.
  let w = position({ a: ['5H', '2C', '7C'], b: ['KH', '3C'], c: ['2S', '4D'], d: ['9H', 'AH'] }, 'a');
  w = play(w, 'a', '5H'); w = play(w, 'b', 'KH'); w = play(w, 'c', '2S');
  w = rules.removePlayer(w, 'b', ctx());
  w = rules.onDeadline(w, ctx());
  assert.deepEqual([...w.gone].sort(), ['2S', '5H', 'KH']);
  assert.equal(w.turn, 'c');

  // The highest of the led suit already left: the next highest still at the table picks up.
  let x = position({ a: ['5H', '2C'], b: ['KH', '3C'], c: ['9H', '4D'], d: ['5D'] }, 'a');
  x = play(x, 'a', '5H'); x = play(x, 'b', 'KH');
  x = rules.removePlayer(x, 'b', ctx());
  x = play(x, 'c', '9H'); x = play(x, 'd', '5D');
  assert.equal(x.resolved.to, 'c');

  // Down to one player: the game ends and they win; a leaver never wins.
  let y = start({ rounds: 5 }, 6);
  y = rules.removePlayer(y, 'a', ctx());
  y = rules.removePlayer(y, 'b', ctx());
  assert.notEqual(y.phase, 'over');
  y = rules.removePlayer(y, 'c', ctx());
  assert.equal(y.phase, 'over');
  assert.deepEqual(rules.result(y).winners, ['d']);
  assert.equal(rules.removePlayer(y, 'd', ctx()), y);

  // Leaving during a game played by bots never breaks it, and the leaver cannot win.
  for (let seed = 1; seed <= 12; seed++) {
    const leaver = P4[seed % 4];
    const g = playGame(400 + seed, () => 'medium', {
      check: seed < 4,
      opts: { rounds: 3 },
      onStep: (st, k) => (k === 10 + seed * 7 ? rules.removePlayer(st, leaver, ctx()) : st),
    });
    assert.equal(g.phase, 'over');
    assert.ok(!rules.result(g).winners.includes(leaver));
  }
  // A leave during the round summary: the next deal skips the empty seat.
  let z = position({ a: ['KH'], b: ['5H'] }, 'a', { players: ['a', 'b', 'c'] });
  z = play(z, 'a', 'KH'); z = play(z, 'b', '5H');
  z = rules.onDeadline(z, ctx());
  assert.equal(z.phase, 'roundEnd');
  z = rules.removePlayer(z, 'c', ctx());
  z = rules.onDeadline(z, ctx());
  assert.equal(z.phase, 'play'); assert.equal(z.hands.a.length + z.hands.b.length, 52); assert.deepEqual(z.hands.c, []);
});

test('bot: legal moves only from its own view, every difficulty, quick', () => {
  const pol = JSON.parse(fs.readFileSync(new URL('./policy.json', import.meta.url)));
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  assert.ok(Array.isArray(pol.weights.lead) && Array.isArray(pol.weights.follow) && Array.isArray(pol.weights.cut));
  const rng = seeded(3);
  let worst = 0;
  for (let n = 3; n <= 6; n++) {
    let s = rules.setup({ players: ids(n), options: { rounds: 1 }, rng, now: 0 });
    while (s.phase !== 'over') {
      if (s.phase !== 'play') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
      const id = s.turn;
      const v = rules.view(s, id);
      assert.deepEqual(legalFor(v), v.legal);
      for (const d of ['easy', 'medium', 'hard']) {
        const t0 = performance.now();
        const b = botMove(v, id, d, rng);
        worst = Math.max(worst, performance.now() - t0);
        assert.equal(rules.validate(s, id, b.move), null);
        assert.ok(b.thinkMs >= 400 && b.thinkMs <= 2500);
      }
      s = rules.apply(s, id, botMove(v, id, 'hard', rng).move, { rng, now: 0 });
    }
  }
  assert.ok(worst < 100, `slowest bot move ${worst.toFixed(1)} ms`);
  const s = start();
  const other = P4.find(x => x !== s.turn);
  assert.equal(botMove(rules.view(s, other), other, 'hard', rng), null, 'not its turn');
  assert.equal(botMove(rules.view(s, null), s.turn, 'hard', rng), null, 'no hand');
  assert.equal(botMove(null, 'a'), null);
  assert.equal(chooseCard(rules.view(s, s.turn), s.turn, 'random', rng), 'AS');
});

// Rate of rounds the brain in one seat is not the Gadha (3 to 6 players, seats rotated).
function safeRate(brain, others, games, seed0) {
  let safe = 0;
  for (let g = 0; g < games; g++) {
    const n = 3 + (g % 4);
    const seat = Math.floor(g / 4) % n;
    const players = ids(n);
    const s = playGame(seed0 + g, id => (id === players[seat] ? brain : others), { opts: { rounds: 1 }, players });
    if (s.history[0].gadha !== players[seat]) safe++;
  }
  return safe / games;
}

test('bot strength over 200 games: hard is rarely the Gadha against easy and random tables', () => {
  const N = 200;
  const fair = [3, 4, 5, 6].reduce((n, k) => n + (k - 1) / k, 0) / 4; // 0.784
  const vsEasy = safeRate('hard', 'easy', N, 50000);
  const vsRandom = safeRate('hard', 'random', N, 60000);
  const easyVsEasy = safeRate('easy', 'easy', N, 50000);
  console.log(`not the Gadha over ${N} one-round games: hard vs easy ${(vsEasy * 100).toFixed(1)}%, hard vs random ${(vsRandom * 100).toFixed(1)}%, easy vs easy ${(easyVsEasy * 100).toFixed(1)}% (fair share ${(fair * 100).toFixed(1)}%)`);
  assert.ok(vsEasy > fair + 0.08, `hard vs easy ${vsEasy}`);
  assert.ok(vsRandom > fair + 0.1, `hard vs random ${vsRandom}`);
});

test('first trick: safe by default, cards set aside and no pick-up; thulla when the option says so', () => {
  const hands = { a: ['AS', '2D'], b: ['KH', '3D'], c: ['2S', '4D'], d: ['5S', '6D'] };
  let s = position(hands, 'a', { first: true });
  s = play(s, 'a', 'AS');
  s = play(s, 'b', 'KH');
  assert.equal(s.phase, 'play', 'no thulla on the opening trick');
  s = play(s, 'c', '2S');
  s = play(s, 'd', '5S');
  assert.equal(s.resolved.kind, 'clear');
  assert.equal(s.resolved.to, 'a');
  s = rules.onDeadline(s, ctx(TRICK_MS));
  assert.equal(s.gone.length, 4);
  assert.equal(s.leader, 'a');
  assert.ok(s.voids.b.includes('S'));
  assert.equal(rules.view(s, 'a').safeTrick, false);

  let t = position(hands, 'a', { first: true, extra: { firstTrick: 'thulla' } });
  t = play(t, 'a', 'AS');
  t = play(t, 'b', 'KH');
  assert.equal(t.resolved.kind, 'thulla');
  assert.equal(t.resolved.to, 'a');
});
