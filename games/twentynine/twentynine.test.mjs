import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, {
  legalPlays, trickWinnerIndex, makeDeck29, cardPoints, sort29, autoTrumpCard, suitOf,
  MIN_BID, MAX_BID, TRICK_MS, HAND_MS, WIN_AT,
} from './index.js';
import { botMove, estimatePoints, maxBidFor, chooseTrumpCard, features, F } from './bot.js';

const P = ['a', 'b', 'c', 'd'];
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ctx = (now = 0, seed = 1) => ({ rng: seeded(seed), now });
const start = (opts = {}, seed = 1) => rules.setup({ players: P, options: opts, rng: seeded(seed), now: 0 });
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const cur = s => rules.actors(s)[0];
const tr = (...pairs) => pairs.map(([p, c]) => ({ p, c }));
const CARD_IN_JSON = /"(J|9|A|10|K|Q|8|7)[SHCD]"/g;

// Every card id a viewer may legitimately see.
function allowedCards(s, viewer) {
  const ok = new Set();
  if (viewer) for (const c of s.hands[viewer]) ok.add(c);
  for (const t of s.tricks) for (const x of t.cards) ok.add(x.c);
  for (const x of s.trick) ok.add(x.c);
  const isBidder = viewer !== null && s.bidder !== null && P[s.bidder] === viewer;
  if (s.trumpCard && (s.revealed || isBidder)) ok.add(s.trumpCard);
  return ok;
}

// Hidden information never shows: other hands, the stock, the face-down trump card and its suit.
function assertHidden(s) {
  for (const viewer of [...P, null]) {
    const v = rules.view(s, viewer);
    const json = JSON.stringify(v);
    const ok = allowedCards(s, viewer);
    for (const m of json.match(CARD_IN_JSON) || []) assert.ok(ok.has(m.slice(1, -1)), `viewer ${viewer} sees ${m} in ${s.phase}`);
    assert.ok(!json.includes('"hands"') && !json.includes('"stock"'));
    if (viewer === null) assert.equal(v.hand, null);
    else assert.deepEqual(v.hand, s.hands[viewer]);
    const isBidder = viewer !== null && s.bidder !== null && P[s.bidder] === viewer;
    if (s.trumpCard && !s.revealed && !isBidder) {
      assert.equal(v.trumpSuit, null); assert.equal(v.trumpCard, null);
      assert.ok(!json.includes(`"${s.trumpCard}"`));
      assert.ok(v.tricks.every(t => t.trumps === false));
    }
    // Another seat's legal moves or hints are never in the view.
    if (viewer === null || P[s.turn] !== viewer) { assert.deepEqual(v.legal, []); assert.equal(v.canReveal, false); assert.equal(v.canPair, false); }
  }
}

// Shuffle everything `viewer` cannot see (other hands, the stock and, before the reveal, the
// face-down trump card) among those same places; the viewer's view must not change.
function shuffleUnseen(s, viewer, rng) {
  const isBidder = s.bidder !== null && P[s.bidder] === viewer;
  const slots = [];
  for (const id of P) if (id !== viewer) slots.push({ id, n: s.hands[id].length });
  const pool = P.filter(id => id !== viewer).flatMap(id => s.hands[id]).concat(s.stock);
  const hiddenIn = s.trumpCard && !s.revealed && !isBidder;
  if (hiddenIn) pool.push(s.trumpCard);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const hands = { ...s.hands };
  let k = 0;
  for (const { id, n } of slots) { hands[id] = sort29(pool.slice(k, k + n)); k += n; }
  const stock = pool.slice(k, k + s.stock.length); k += s.stock.length;
  const out = { ...s, hands, stock };
  if (hiddenIn) { out.trumpCard = pool[k]; out.trumpSuit = suitOf(pool[k]); }
  return out;
}

// Plays a whole game with bots; `diff(id)` picks the difficulty.
function playGame(seed, diff, { check = false, opts = { hands: 8 }, mc = { samples: 16, budgetMs: Infinity, minSamples: 16 }, onStep } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players: P, options: opts, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over') {
    if (check) assertHidden(s);
    if (onStep) onStep(s, rng);
    if (s.phase === 'trick' || s.phase === 'handEnd') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = cur(s);
    const b = botMove(rules.view(s, id), id, diff(id), rng, { mc });
    assert.ok(b && b.move, 'bot moved');
    assert.equal(rules.validate(s, id, b.move), null, `bot move legal: ${JSON.stringify(b.move)} in ${s.phase}`);
    assert.ok(b.thinkMs >= 300 && b.thinkMs <= 2500);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    if (++steps > 6000) throw new Error('runaway');
  }
  return s;
}

// A play-phase state built by hand. hands: [a, b, c, d]; bidder and seats are indexes.
function craft({ hands, trumpCard, bidder = 0, dealer = 3, target = 16, turn, trick = [], revealed = false, revealAt = null,
  tricks = [], points = [0, 0], pairRule = true, mustTrump = null, phase = 'play', trickWinner = null, teamScore = [0, 0], handNo = 1 }) {
  const s = start();
  return {
    ...s, phase, dealer, dealRound: 2, handNo, teamScore, pairRule,
    hands: Object.fromEntries(P.map((id, i) => [id, hands[i].slice()])),
    stock: [], bids: { a: target, b: 'pass', c: 'pass', d: 'pass' }, high: { p: P[bidder], n: target },
    bidder, bid: target, target, trumpCard, trumpSuit: suitOf(trumpCard), revealed, revealedBy: null, revealAt, mustTrump,
    mult: 1, doubledBy: null, dstage: null, leader: turn ?? null, turn: turn ?? null, trick, tricks, trickWinner, points, pair: null,
    deadlineAt: 1000,
  };
}

// Hidden heart J; a (seat 0) is the bidder.
const H = {
  a: ['9H', 'AH', 'KS', 'QS', '8S', '7C', '8D'],
  b: ['10H', 'KH', 'QH', '9S', '7S', 'JC', '9C', 'AC'],
  c: ['8H', '7H', 'JS', 'AS', '10S', 'KC', 'QC', '8C'],
  d: ['JD', '9D', 'AD', '10D', 'KD', 'QD', '7D', '10C'],
};
const handsOf = () => [sort29(H.a), sort29(H.b), sort29(H.c), sort29(H.d)];

test('pack, card order and points', () => {
  const deck = makeDeck29();
  assert.equal(deck.length, 32); assert.equal(new Set(deck).size, 32);
  assert.equal(deck.reduce((n, c) => n + cardPoints(c), 0), 28);
  assert.deepEqual(sort29(['7S', 'JS', 'AS', '9S', '10S', 'KS', 'QS', '8S']), ['JS', '9S', 'AS', '10S', 'KS', 'QS', '8S', '7S']);
  const all = new Set([...H.a, ...H.b, ...H.c, ...H.d, 'JH']);
  assert.equal(all.size, 32);
});

test('setup: first deal of four, options, dealer, determinism', () => {
  const s = start();
  assert.equal(s.phase, 'bid'); assert.equal(s.handsCap, 12); assert.equal(s.turnMs, 30000);
  assert.equal(s.doubling, true); assert.equal(s.pairRule, true);
  for (const id of P) assert.equal(s.hands[id].length, 4);
  assert.equal(s.stock.length, 16);
  assert.deepEqual([...P.flatMap(id => s.hands[id]), ...s.stock].sort(), makeDeck29().sort());
  assert.equal(P[(s.dealer + 1) % 4], cur(s), 'the player after the dealer bids first');
  const o = start({ hands: 8, turnSeconds: 15, doubling: false, pair: false });
  assert.deepEqual([o.handsCap, o.turnMs, o.doubling, o.pairRule], [8, 15000, false, false]);
  const bad = start({ hands: 999, turnSeconds: 'x', doubling: 'yes', pair: 1, extra: 5 });
  assert.deepEqual([bad.handsCap, bad.turnMs, bad.doubling, bad.pairRule], [12, 30000, true, true]);
  assert.deepEqual(start({}, 9), start({}, 9));
  assert.notDeepEqual(start({}, 9).hands, start({}, 10).hands);
  assert.throws(() => rules.setup({ players: ['a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
  assert.throws(() => rules.setup({ players: ['a', 'a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
  assert.equal(rules.minPlayers, 4); assert.equal(rules.maxPlayers, 4);
});

test('bidding: limits, order, passing, end of the auction', () => {
  let s = start();
  const first = cur(s);
  const other = P.find(x => x !== first);
  assert.equal(rules.validate(s, first, { type: 'bid', n: 15 }), 'bid-too-low');
  assert.equal(rules.validate(s, first, { type: 'bid', n: 29 }), 'bid-too-high');
  assert.equal(rules.validate(s, first, { type: 'bid', n: 17.5 }), 'bad-bid');
  assert.equal(rules.validate(s, first, { type: 'bid', n: '17' }), 'bad-bid');
  assert.equal(rules.validate(s, other, { type: 'bid', n: 17 }), 'not-your-turn');
  assert.equal(rules.validate(s, other, { type: 'pass' }), 'not-your-turn');
  assert.equal(rules.validate(s, first, { type: 'bid', n: MIN_BID }), null);
  s = rules.apply(s, first, { type: 'bid', n: 18 }, ctx());
  const second = cur(s);
  assert.equal(second, P[(P.indexOf(first) + 1) % 4]);
  assert.equal(rules.validate(s, second, { type: 'bid', n: 18 }), 'bid-too-low', 'must be higher than the current bid');
  assert.equal(rules.validate(s, second, { type: 'bid', n: 17 }), 'bid-too-low');
  s = rules.apply(s, second, { type: 'pass' }, ctx());
  const third = cur(s);
  s = rules.apply(s, third, { type: 'bid', n: 20 }, ctx());
  const fourth = cur(s);
  s = rules.apply(s, fourth, { type: 'pass' }, ctx());
  assert.equal(cur(s), first, 'passed players are skipped');
  s = rules.apply(s, first, { type: 'bid', n: 21 }, ctx());
  assert.equal(cur(s), third);
  s = rules.apply(s, third, { type: 'pass' }, ctx());
  assert.equal(s.phase, 'trump', 'three passes after a bid end the auction');
  assert.equal(P[s.bidder], first); assert.equal(s.bid, 21); assert.equal(s.target, 21);
  assert.equal(cur(s), first);
  // a bid of 28 ends it at once
  let t = start({}, 2);
  t = rules.apply(t, cur(t), { type: 'bid', n: MAX_BID }, ctx());
  assert.equal(t.phase, 'trump'); assert.equal(t.bid, 28);
  // the last player may still bid after three passes with no bid
  let u = start({}, 3);
  for (let i = 0; i < 3; i++) u = rules.apply(u, cur(u), { type: 'pass' }, ctx());
  assert.equal(u.phase, 'bid');
  const last = cur(u);
  const v = rules.apply(u, last, { type: 'bid', n: 16 }, ctx());
  assert.equal(v.phase, 'trump'); assert.equal(P[v.bidder], last);
});

test('all four pass: thrown in and dealt again by the next dealer', () => {
  let s = start({}, 4);
  const dealer = s.dealer;
  const deal = s.deal;
  const hands = s.hands;
  for (let i = 0; i < 4; i++) s = rules.apply(s, cur(s), { type: 'pass' }, ctx(0, 50 + i));
  assert.equal(s.phase, 'bid'); assert.equal(s.dealer, (dealer + 1) % 4); assert.equal(s.handNo, 1);
  assert.equal(s.deal, deal + 1); assert.equal(s.notice, 'redeal');
  assert.notDeepEqual(s.hands, hands);
  assert.ok(Object.values(s.bids).every(b => b === null));
  assert.equal(rules.view(s, 'a').notice, 'redeal');
  s = rules.apply(s, cur(s), { type: 'bid', n: 16 }, ctx());
  assert.equal(s.notice, null);
});

test('trump choice: hidden card, second deal of four', () => {
  let s = start({}, 5);
  const b = cur(s);
  s = rules.apply(s, b, { type: 'bid', n: 17 }, ctx());
  while (s.phase === 'bid') s = rules.apply(s, cur(s), { type: 'pass' }, ctx());
  assert.equal(s.phase, 'trump');
  const other = P.find(x => x !== b);
  const theirs = s.hands[other][0];
  assert.equal(rules.validate(s, other, { type: 'trump', card: theirs }), 'not-your-turn');
  assert.equal(rules.validate(s, b, { type: 'trump', card: theirs }), 'not-in-hand');
  assert.equal(rules.validate(s, b, { type: 'trump', card: 'XX' }), 'bad-card');
  assert.equal(rules.validate(s, b, { type: 'trump', card: '2S' }), 'bad-card', 'not in a 29 pack');
  assert.equal(rules.validate(s, b, { type: 'bid', n: 20 }), 'wrong-phase');
  assert.deepEqual(rules.view(s, b).legal, s.hands[b]);
  const card = s.hands[b][1];
  s = rules.apply(s, b, { type: 'trump', card }, ctx());
  assert.equal(s.trumpCard, card); assert.equal(s.trumpSuit, suitOf(card));
  assert.equal(s.hands[b].length, 7); assert.ok(!s.hands[b].includes(card));
  for (const id of P.filter(x => x !== b)) assert.equal(s.hands[id].length, 8);
  assert.equal(s.stock.length, 0); assert.equal(s.dealRound, 2);
  assert.equal(s.phase, 'double');
  const vb = rules.view(s, b);
  assert.equal(vb.trumpCard, card); assert.equal(vb.trumpSuit, suitOf(card)); assert.equal(vb.trumpDown, true);
  const vo = rules.view(s, other);
  assert.equal(vo.trumpCard, null); assert.equal(vo.trumpSuit, null); assert.equal(vo.trumpDown, true);
  assertHidden(s);
});

test('double and redouble', () => {
  const toDouble = (opts = {}) => {
    let s = start(opts, 6);
    const b = cur(s);
    s = rules.apply(s, b, { type: 'bid', n: 18 }, ctx());
    while (s.phase === 'bid') s = rules.apply(s, cur(s), { type: 'pass' }, ctx());
    return rules.apply(s, b, { type: 'trump', card: s.hands[b][0] }, ctx());
  };
  let s = toDouble();
  const bidder = s.bidder;
  assert.equal(s.turn, (bidder + 1) % 4, 'the opponent after the bidder decides first');
  assert.equal(rules.validate(s, cur(s), { type: 'redouble', yes: true }), 'wrong-phase');
  assert.equal(rules.validate(s, cur(s), { type: 'double', yes: 'yes' }), 'bad-move');
  assert.equal(rules.validate(s, P[bidder], { type: 'double', yes: true }), 'not-your-turn');
  let n = rules.apply(s, cur(s), { type: 'double', yes: false }, ctx());
  assert.equal(n.turn, (bidder + 3) % 4);
  n = rules.apply(n, cur(n), { type: 'double', yes: false }, ctx());
  assert.equal(n.phase, 'play'); assert.equal(n.mult, 1);
  assert.equal(n.turn, (n.dealer + 1) % 4, 'the player after the dealer leads');
  // doubled, then redoubled
  let d = rules.apply(s, cur(s), { type: 'double', yes: true }, ctx());
  assert.equal(d.mult, 2); assert.equal(d.turn, bidder); assert.equal(d.dstage, 'redouble');
  assert.equal(rules.validate(d, P[bidder], { type: 'double', yes: true }), 'wrong-phase');
  const r = rules.apply(d, P[bidder], { type: 'redouble', yes: true }, ctx());
  assert.equal(r.mult, 4); assert.equal(r.phase, 'play');
  const nr = rules.apply(d, P[bidder], { type: 'redouble', yes: false }, ctx());
  assert.equal(nr.mult, 2); assert.equal(nr.phase, 'play');
  // second opponent doubles
  let e = rules.apply(s, cur(s), { type: 'double', yes: false }, ctx());
  e = rules.apply(e, cur(e), { type: 'double', yes: true }, ctx());
  assert.equal(e.mult, 2); assert.equal(e.turn, bidder);
  // option off: straight to play
  const off = toDouble({ doubling: false });
  assert.equal(off.phase, 'play');
  assert.equal(rules.validate(off, cur(off), { type: 'double', yes: true }), 'wrong-phase');
});

test('follow suit, trick winner with and without the revealed trump', () => {
  const hand = ['JS', '9H', '7H', 'KC'];
  assert.deepEqual(legalPlays(hand, []), hand);
  assert.deepEqual(legalPlays(hand, tr(['a', 'AH'])), ['9H', '7H']);
  assert.deepEqual(legalPlays(hand, tr(['a', 'AD'])), hand, 'cannot follow: any card');
  assert.deepEqual(legalPlays(hand, tr(['a', 'AD']), 'S'), ['JS'], 'asked for trump: must trump');
  assert.deepEqual(legalPlays(['KC', '8D'], tr(['a', 'AH']), 'S'), ['KC', '8D'], 'asked, no trump: any card');
  // rank order J 9 A 10 K Q 8 7
  assert.equal(trickWinnerIndex(tr(['a', 'AH'], ['b', '9H'], ['c', 'JH'], ['d', '10H'])), 2);
  assert.equal(trickWinnerIndex(tr(['a', '10H'], ['b', 'KH'], ['c', 'AH'], ['d', 'QH'])), 2);
  // off-suit and hidden trump cards do not win
  assert.equal(trickWinnerIndex(tr(['a', '7H'], ['b', 'JS'], ['c', '8H'], ['d', 'JC'])), 2);
  assert.equal(trickWinnerIndex(tr(['a', '7H'], ['b', 'JS'], ['c', '8H'], ['d', '7S']), null), 2);
  // revealed trump wins; higher trump beats lower
  assert.equal(trickWinnerIndex(tr(['a', 'JH'], ['b', '7S'], ['c', '9H'], ['d', 'AD']), 'S'), 1);
  assert.equal(trickWinnerIndex(tr(['a', 'JH'], ['b', '7S'], ['c', '9S'], ['d', 'AD']), 'S'), 2);
  assert.equal(trickWinnerIndex(tr(['a', '7S'], ['b', 'JS'], ['c', 'AH'], ['d', '9S']), 'S'), 1);
});

test('reveal: asking, the card returns to the bidder, must trump, the trick counts trumps', () => {
  const s0 = craft({ hands: handsOf(), trumpCard: 'JH', bidder: 0, turn: 3 });
  assertHidden(s0);
  assert.equal(rules.validate(s0, 'd', { type: 'reveal' }), 'cannot-reveal-lead');
  let s = rules.apply(s0, 'd', { type: 'play', card: 'JD' }, ctx());
  assert.equal(rules.validate(s, 'a', { type: 'reveal' }), 'can-follow-suit');
  assert.equal(rules.validate(s, 'a', { type: 'play', card: '9H' }), 'must-follow-suit');
  assert.equal(rules.validate(s, 'a', { type: 'play', card: 'JH' }), 'trump-card-hidden', 'only the bidder hears about its own hidden card');
  s = rules.apply(s, 'a', { type: 'play', card: '8D' }, ctx());
  // b holds no diamonds: may play anything, or ask
  assert.equal(rules.validate(s, 'b', { type: 'play', card: 'JH' }), 'not-in-hand', 'the hidden card is just not in hand for others');
  const vb = rules.view(s, 'b');
  assert.equal(vb.canReveal, true); assert.equal(vb.legal.length, 8);
  assert.equal(rules.view(s, 'c').canReveal, false);
  const r = rules.apply(s, 'b', { type: 'reveal' }, ctx(500));
  assert.equal(r.revealed, true); assert.equal(r.revealedBy, 'b'); assert.equal(r.mustTrump, 'b');
  assert.equal(r.turn, 1, 'still b to play'); assert.equal(r.deadlineAt, 500 + r.turnMs);
  assert.ok(r.hands.a.includes('JH')); assert.equal(r.hands.a.length, 7);
  for (const id of P) { const v = rules.view(r, id); assert.equal(v.trumpSuit, 'H'); assert.equal(v.trumpCard, 'JH'); assert.equal(v.trumpDown, false); }
  assert.equal(rules.view(r, null).trumpSuit, 'H');
  assertHidden(r);
  assert.deepEqual(rules.view(r, 'b').legal, ['10H', 'KH', 'QH']);
  assert.equal(rules.validate(r, 'b', { type: 'play', card: '9S' }), 'must-play-trump');
  assert.equal(rules.validate(r, 'b', { type: 'reveal' }), 'already-revealed');
  let t = rules.apply(r, 'b', { type: 'play', card: '10H' }, ctx());
  // c is not forced to trump
  assert.equal(rules.view(t, 'c').legal.length, 8);
  t = rules.apply(t, 'c', { type: 'play', card: '8H' }, ctx());
  assert.equal(t.phase, 'trick'); assert.equal(t.trickWinner, 'b');
  t = rules.onDeadline(t, ctx());
  assert.deepEqual(t.points, [0, 4]); assert.equal(t.tricks[0].trumps, true);
  assert.equal(cur(t), 'b'); assert.equal(t.mustTrump, null);
});

test('before the reveal a trump-suit card has no power; in the reveal trick it does', () => {
  let s = craft({ hands: handsOf(), trumpCard: 'JH', bidder: 0, turn: 3 });
  s = rules.apply(s, 'd', { type: 'play', card: 'JD' }, ctx());
  s = rules.apply(s, 'a', { type: 'play', card: '8D' }, ctx());
  const before = rules.apply(s, 'b', { type: 'play', card: 'KH' }, ctx());
  let n = rules.apply(before, 'c', { type: 'play', card: '7H' }, ctx());
  assert.equal(n.trickWinner, 'd', 'hidden trump: the jack of the led suit wins');
  n = rules.onDeadline(n, ctx());
  assert.equal(n.tricks[0].trumps, false); assert.deepEqual(n.points, [0, 3]);
  // c asks in the same trick: b's heart, played before, now counts as trump
  let m = rules.apply(before, 'c', { type: 'reveal' }, ctx());
  assert.deepEqual(rules.view(m, 'c').legal, ['8H', '7H']);
  m = rules.apply(m, 'c', { type: 'play', card: '7H' }, ctx());
  assert.equal(m.trickWinner, 'b');
});

test('the bidder asks for trump: the hidden card comes back and a trump must be played', () => {
  // d leads a club; a has 7C... give a no clubs instead.
  const hands = handsOf();
  hands[0] = sort29(['9H', 'AH', 'KS', 'QS', '8S', '8D', '7D'].map(c => c));
  hands[3] = sort29(['JD', '9D', 'AD', '10D', 'KD', 'QD', '7C', '10C']);
  let s = craft({ hands, trumpCard: 'JH', bidder: 0, turn: 3 });
  s = rules.apply(s, 'd', { type: 'play', card: '10C' }, ctx());
  assert.equal(rules.view(s, 'a').canReveal, true);
  s = rules.apply(s, 'a', { type: 'reveal' }, ctx());
  assert.deepEqual(rules.view(s, 'a').legal, ['JH', '9H', 'AH']);
  assert.equal(rules.validate(s, 'a', { type: 'play', card: 'JH' }), null);
});

test('the bidder with only the face-down card left turns it up automatically', () => {
  const dummy = Array.from({ length: 6 }, () => ({ leader: 'a', winner: 'a', trumps: false, cards: tr(['a', '7S'], ['b', '8S'], ['c', 'QS'], ['d', 'KS']) }));
  const s = craft({ hands: [[], ['9S'], ['8C'], ['7D']], trumpCard: 'JH', bidder: 0, phase: 'trick', trickWinner: 'a', tricks: dummy,
    trick: tr(['a', 'AS'], ['b', '7C'], ['c', 'JC'], ['d', '8D']) });
  const n = rules.onDeadline(s, ctx(10));
  assert.equal(n.phase, 'play'); assert.equal(cur(n), 'a');
  assert.equal(n.revealed, true); assert.equal(n.revealedBy, null); assert.equal(n.mustTrump, null);
  assert.deepEqual(n.hands.a, ['JH']);
  assert.deepEqual(rules.view(n, 'a').legal, ['JH']);
});

test('pair: target -4 for the bidding team, +4 for the opponents, within 16..28', () => {
  const afterReveal = (opts) => {
    let s = craft({ hands: handsOf(), trumpCard: 'JH', bidder: 0, turn: 3, ...opts });
    s = rules.apply(s, 'd', { type: 'play', card: 'JD' }, ctx());
    s = rules.apply(s, 'a', { type: 'play', card: '8D' }, ctx());
    return s;
  };
  let s = afterReveal({ target: 18 });
  assert.equal(rules.validate(s, 'b', { type: 'pair' }), 'trump-hidden');
  s = rules.apply(s, 'b', { type: 'reveal' }, ctx());
  assert.equal(rules.validate(s, 'b', { type: 'pair' }), 'pair-need-trick');
  s = rules.apply(s, 'b', { type: 'play', card: '10H' }, ctx());
  assert.equal(rules.validate(s, 'b', { type: 'pair' }), 'not-your-turn');
  s = rules.apply(s, 'c', { type: 'play', card: '7H' }, ctx());
  s = rules.onDeadline(s, ctx());
  assert.equal(cur(s), 'b');
  assert.equal(rules.view(s, 'b').canPair, true);
  const p = rules.apply(s, 'b', { type: 'pair' }, ctx());
  assert.equal(p.target, 22); assert.deepEqual(p.pair, { p: 'b', team: 1, change: 4 });
  assert.equal(rules.validate(p, 'b', { type: 'pair' }), 'pair-shown');
  assert.equal(cur(p), 'b', 'showing the pair is not a turn');
  assert.deepEqual(rules.view(p, 'a').pair, p.pair);
  // capped at 28
  let hi = afterReveal({ target: 26 });
  hi = rules.apply(hi, 'b', { type: 'reveal' }, ctx());
  hi = rules.apply(hi, 'b', { type: 'play', card: '10H' }, ctx());
  hi = rules.onDeadline(rules.apply(hi, 'c', { type: 'play', card: '7H' }, ctx()), ctx());
  assert.equal(rules.apply(hi, 'b', { type: 'pair' }, ctx()).target, 28);
  // bidding team: b is the bidder this time (b holds K and Q of hearts)
  const hands = handsOf();
  const mk = target => craft({ hands, trumpCard: 'JH', bidder: 1, target, turn: 1, revealed: true, revealAt: 0,
    tricks: [{ leader: 'd', winner: 'd', trumps: true, cards: tr(['d', 'AD'], ['a', '7D'], ['b', '8D'], ['c', '9D']) }] });
  assert.equal(rules.apply(mk(24), 'b', { type: 'pair' }, ctx()).target, 20);
  const low = rules.apply(mk(18), 'b', { type: 'pair' }, ctx());
  assert.equal(low.target, 16); assert.equal(low.pair.change, -2);
  // tricks before the reveal do not count
  const early = craft({ hands, trumpCard: 'JH', bidder: 1, target: 20, turn: 1, revealed: true, revealAt: 1,
    tricks: [{ leader: 'd', winner: 'd', trumps: false, cards: tr(['d', 'AD'], ['a', '7D'], ['b', '8D'], ['c', '9D']) }] });
  assert.equal(rules.validate(early, 'b', { type: 'pair' }), 'pair-need-trick');
  assert.equal(rules.validate(early, 'c', { type: 'pair' }), 'not-your-turn');
  // someone without the pair
  const noPair = { ...mk(20), turn: 3, leader: 3 };
  assert.equal(rules.validate(noPair, 'd', { type: 'pair' }), 'no-pair');
  // option off
  assert.equal(rules.validate({ ...mk(20), pairRule: false }, 'b', { type: 'pair' }), 'pair-off');
});

function lastTrickState({ teamScore = [0, 0], points, target = 16, mult = 1, handNo = 1, handsCap = 12, bidder = 0 }) {
  const dummy = Array.from({ length: 7 }, () => ({ leader: 'a', winner: 'a', trumps: true, cards: tr(['a', '7S'], ['b', '8S'], ['c', 'QS'], ['d', 'KS']) }));
  return { ...craft({ hands: [[], [], [], []], trumpCard: 'JH', bidder, target, phase: 'trick', trickWinner: 'a', tricks: dummy, revealed: true, revealAt: 0,
    trick: tr(['a', '7H'], ['b', '7C'], ['c', '8C'], ['d', '7D']), points, teamScore, handNo }), mult, handsCap };
}

test('scoring: made and failed, doubled and redoubled, hand summary', () => {
  let s = rules.onDeadline(lastTrickState({ points: [16, 12] }), ctx(5));
  assert.equal(s.phase, 'handEnd'); assert.deepEqual(s.teamScore, [1, 0]); assert.equal(s.deadlineAt, 5 + HAND_MS);
  const h = s.history[0];
  assert.deepEqual([h.made, h.bid, h.target, h.trump, h.mult], [true, 16, 16, 'H', 1]);
  assert.deepEqual(h.points, [16, 12]); assert.deepEqual(h.delta, [1, 0]);
  assert.equal(rules.view(s, null).history[0].points[0], 16, 'card points per hand are shown');
  s = rules.onDeadline(lastTrickState({ points: [15, 13] }), ctx());
  assert.deepEqual(s.teamScore, [-1, 0]); assert.equal(s.history[0].made, false);
  assert.deepEqual(rules.onDeadline(lastTrickState({ points: [10, 18], mult: 2 }), ctx()).teamScore, [-2, 0]);
  assert.deepEqual(rules.onDeadline(lastTrickState({ points: [20, 8], mult: 4 }), ctx()).teamScore, [4, 0]);
  assert.deepEqual(rules.onDeadline(lastTrickState({ points: [8, 20], bidder: 1, target: 18 }), ctx()).teamScore, [0, 1]);
  // next hand: dealer moves on, new four-card deal
  const n = rules.onDeadline(rules.onDeadline(lastTrickState({ points: [16, 12] }), ctx()), ctx(20, 3));
  assert.equal(n.phase, 'bid'); assert.equal(n.handNo, 2); assert.equal(n.dealer, 0);
  for (const id of P) assert.equal(n.hands[id].length, 4);
});

test('game end: +6 wins, -6 loses, hand limit, draw', () => {
  let s = rules.onDeadline(lastTrickState({ teamScore: [5, 2], points: [20, 8] }), ctx());
  assert.equal(s.phase, 'over'); assert.deepEqual(rules.result(s), { winners: ['a', 'c'], draw: false, scores: { a: 6, b: 2, c: 6, d: 2 } });
  assert.equal(rules.deadline(s), null); assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.validate(s, 'a', { type: 'pass' }), 'game-over');
  assert.deepEqual(rules.view(s, 'b').winners, ['a', 'c']); assert.equal(rules.view(s, 'b').winnerTeam, 0);
  s = rules.onDeadline(lastTrickState({ teamScore: [-5, 3], points: [10, 18] }), ctx());
  assert.equal(s.phase, 'over'); assert.deepEqual(rules.result(s).winners, ['b', 'd']);
  s = rules.onDeadline(lastTrickState({ teamScore: [-4, 3], points: [10, 18], mult: 2 }), ctx());
  assert.equal(s.phase, 'over'); assert.deepEqual(rules.result(s).winners, ['b', 'd'], 'doubled loss to -6');
  s = rules.onDeadline(lastTrickState({ teamScore: [1, 2], points: [20, 8], handNo: 8, handsCap: 8 }), ctx());
  assert.equal(s.phase, 'over'); assert.equal(rules.result(s).draw, true, 'equal after the hand limit');
  s = rules.onDeadline(lastTrickState({ teamScore: [3, 2], points: [20, 8], handNo: 8, handsCap: 8 }), ctx());
  assert.deepEqual(rules.result(s).winners, ['a', 'c']);
  assert.equal(WIN_AT, 6);
});

test('timeouts: pass, forced 16, trump card, no double, lowest legal card; trick timer', () => {
  let s = start({}, 7);
  const first = cur(s);
  s = rules.onDeadline(s, ctx(100));
  assert.equal(s.bids[first], 'pass'); assert.equal(s.autoCount[first], 1); assert.equal(s.deadlineAt, 100 + s.turnMs);
  s = rules.onDeadline(rules.onDeadline(s, ctx()), ctx());
  const last = cur(s);
  s = rules.onDeadline(s, ctx());
  assert.equal(s.bids[last], 16, 'the last player bids 16 rather than throw the deal in'); assert.equal(s.phase, 'trump');
  const hand = s.hands[last];
  s = rules.onDeadline(s, ctx());
  assert.equal(s.trumpCard, autoTrumpCard(hand));
  assert.equal(s.phase, 'double');
  s = rules.onDeadline(rules.onDeadline(s, ctx()), ctx());
  assert.equal(s.phase, 'play'); assert.equal(s.mult, 1);
  const id = cur(s);
  const legal = rules.view(s, id).legal;
  s = rules.onDeadline(s, ctx());
  assert.ok(legal.includes(s.trick[0].c));
  while (s.phase === 'play') s = rules.onDeadline(s, ctx(200));
  assert.equal(s.phase, 'trick'); assert.equal(s.deadlineAt, 200 + TRICK_MS); assert.deepEqual(rules.actors(s), []);
  const w = s.trickWinner;
  s = rules.onDeadline(s, ctx());
  assert.equal(cur(s), w);
  // a whole game of timeouts ends
  let g = start({ hands: 8 }, 8);
  for (let i = 0; i < 5000 && g.phase !== 'over'; i++) g = rules.onDeadline(g, ctx(i));
  assert.equal(g.phase, 'over');
  assert.equal(autoTrumpCard(['JS', '7H', '8H', 'AD']), '7H');
});

test('leaving: the seat plays itself; a whole team leaving ends the game', () => {
  const rng = seeded(9);
  let s = rules.setup({ players: P, options: { hands: 8 }, rng, now: 0 });
  const id = cur(s);
  s = rules.removePlayer(s, id, { rng, now: 0 });
  assert.notEqual(cur(s), id, 'the left seat acted at once');
  assert.equal(rules.validate(s, id, { type: 'pass' }), 'player-left');
  assert.ok(rules.view(s, 'a').left.includes(id));
  assert.equal(rules.removePlayer(s, id, { rng, now: 0 }), s);
  // the game still finishes with bots for the rest
  let g = s;
  for (let i = 0; i < 6000 && g.phase !== 'over'; i++) {
    if (!rules.actors(g).length) { g = rules.onDeadline(g, { rng, now: 0 }); continue; }
    const p = cur(g);
    g = rules.apply(g, p, botMove(rules.view(g, p), p, 'medium', rng).move, { rng, now: 0 });
  }
  assert.equal(g.phase, 'over');
  // both of a team
  const seat = P.indexOf(id);
  const mate = P[(seat + 2) % 4];
  const e = rules.removePlayer(s, mate, { rng, now: 0 });
  assert.equal(e.phase, 'over');
  const r = rules.result(e);
  assert.deepEqual(r.winners.sort(), P.filter((_, i) => i % 2 !== seat % 2).sort());
  assert.equal(rules.removePlayer(e, P[(seat + 1) % 4], { rng, now: 0 }), e);
  // one of each team left: game goes on
  const two = rules.removePlayer(s, P[(seat + 1) % 4], { rng, now: 0 });
  assert.notEqual(two.phase, 'over');
  // a winner who left is not listed while the partner stays
  const w = rules.result(rules.removePlayer(two, mate, { rng, now: 0 }));
  assert.deepEqual(w.winners, [P[(seat + 3) % 4]]);
});

test('hostile input shapes', () => {
  const s = deepFreeze(start({}, 10));
  const id = cur(s);
  const bad = [null, undefined, 5, 'bid', [], {}, { type: 'bid' }, { type: 'bid', n: null }, { type: 'bid', n: 17, x: 1 },
    { type: 'pass', n: 1 }, { type: 'play', card: s.hands[id][0] }, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' },
    { type: 'toString' }, { type: 'reveal' }, { type: 'pair' }, { type: 'trump', card: s.hands[id][0] }, { type: 'double', yes: true },
    { type: 7 }, Object.create({ type: 'pass' }), { type: 'bid', n: Infinity }, { type: 'bid', n: NaN }, { type: 'bid', n: 1e308 }];
  for (const m of bad) {
    const code = rules.validate(s, id, m);
    assert.equal(typeof code, 'string', JSON.stringify(m));
    assert.match(code, /^[a-z-]+$/);
  }
  assert.equal(rules.validate(s, 'zz', { type: 'pass' }), 'not-a-player');
  assert.equal(rules.validate(s, null, { type: 'pass' }), 'not-a-player');
  assert.equal(rules.validate(s, '__proto__', { type: 'pass' }), 'not-a-player');
  const play = craft({ hands: handsOf(), trumpCard: 'JH', bidder: 0, turn: 3 });
  for (const card of [['JD'], { c: 'JD' }, 'jd', 'JD ', '1D', '10', '', 5, null]) assert.equal(rules.validate(play, 'd', { type: 'play', card }), 'bad-card');
  assert.equal(rules.validate(play, 'd', { type: 'play', card: 'JS' }), 'not-in-hand');
  assert.equal(rules.validate(play, 'd', { type: 'pass' }), 'wrong-phase');
});

test('purity: no mutation, plain JSON, deterministic replays', () => {
  const run = seed => {
    const rng = seeded(seed);
    let s = rules.setup({ players: P, options: { hands: 8 }, rng, now: 0 });
    for (let i = 0; i < 160 && s.phase !== 'over'; i++) {
      const before = JSON.stringify(s);
      deepFreeze(s);
      let next;
      if (rules.actors(s).length) { const id = cur(s); next = rules.apply(s, id, botMove(rules.view(s, id), id, 'medium', rng).move, { rng, now: i }); }
      else next = rules.onDeadline(s, { rng, now: i });
      assert.equal(JSON.stringify(s), before);
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      s = next;
    }
    return s;
  };
  assert.deepEqual(run(12), run(12));
});

test('hidden information: every seat and spectators, every step of bot games', () => {
  for (const seed of [21, 22, 23]) playGame(seed, id => (id === 'a' || id === 'c' ? 'medium' : 'easy'), { check: true, opts: { hands: 8 } });
});

test('views are identical whatever the unseen cards are', () => {
  let checked = 0;
  playGame(31, () => 'medium', {
    opts: { hands: 8 },
    onStep: (s, rng) => {
      if (s.revealed || s.pair) return;
      for (const viewer of P) {
        const other = shuffleUnseen(s, viewer, rng);
        assert.deepEqual(rules.view(other, viewer), rules.view(s, viewer));
        // and the viewer's own move gets the same answer
        if (P[s.turn] === viewer && s.phase === 'play') {
          for (const c of [...s.hands[viewer], 'JH', 'JS']) {
            const m = { type: 'play', card: c };
            if (viewer !== P[s.bidder]) assert.equal(rules.validate(other, viewer, m), rules.validate(s, viewer, m));
          }
          assert.equal(rules.validate(other, viewer, { type: 'reveal' }), rules.validate(s, viewer, { type: 'reveal' }));
        }
        checked++;
      }
      const spectator = shuffleUnseen(s, null, rng);
      assert.deepEqual(rules.view(spectator, null), rules.view(s, null));
    },
  });
  assert.ok(checked > 50);
});

test('chat secrets: the bidder may not name the hidden trump suit', () => {
  const s = craft({ hands: handsOf(), trumpCard: 'JH', bidder: 0, turn: 3 });
  assert.deepEqual(rules.chatSecrets(s, 'a'), ['heart', 'पान']);
  assert.deepEqual(rules.chatSecrets(s, 'b'), []);
  assert.deepEqual(rules.chatSecrets({ ...s, revealed: true }, 'a'), []);
  assert.deepEqual(rules.chatSecrets(start(), 'a'), []);
});

test('bot: learned bid model and policy file', () => {
  const pol = JSON.parse(fs.readFileSync(new URL('./policy.json', import.meta.url)));
  assert.equal(pol.weights.length, F);
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  const strong = ['JS', '9S', 'AS', '10S'];
  const weak = ['7S', '8H', 'QC', 'KD'];
  assert.ok(estimatePoints(strong) > estimatePoints(weak) + 4, `${estimatePoints(strong)} vs ${estimatePoints(weak)}`);
  assert.ok(maxBidFor(strong) >= 16); assert.ok(maxBidFor(weak) < 16);
  assert.equal(features(strong).length, F);
  assert.equal(chooseTrumpCard(['JS', '9S', '7S', 'AD']), '7S', 'lowest card of the chosen suit goes face down');
});

test('bots: legal at every level, not their turn returns null', () => {
  for (const [seed, mix] of [[41, ['easy', 'medium']], [42, ['hard', 'easy']], [43, ['medium', 'hard']], [44, ['hard', 'hard']]]) {
    playGame(seed, id => mix[P.indexOf(id) % 2], { opts: { hands: 8 } });
  }
  playGame(45, () => 'medium', { opts: { hands: 8, doubling: false, pair: false } });
  const s = start();
  const notMe = P.find(x => x !== cur(s));
  assert.equal(botMove(rules.view(s, notMe), notMe, 'hard'), null);
  assert.equal(botMove(null, 'a', 'hard'), null);
});

test('bot speed: hard moves stay under 100 ms', () => {
  const rng = seeded(51);
  // warm up the JIT
  playGame(52, () => 'hard', { opts: { hands: 8 }, mc: { samples: 8, budgetMs: Infinity, minSamples: 8 } });
  let worst = 0;
  let n = 0;
  for (let g = 0; g < 3; g++) {
    let s = rules.setup({ players: P, options: { hands: 8 }, rng, now: 0 });
    for (let i = 0; i < 400 && s.phase !== 'over' && s.handNo <= 2; i++) {
      if (!rules.actors(s).length) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
      const id = cur(s);
      const v = rules.view(s, id);
      const time = () => { const t0 = performance.now(); botMove(v, id, 'hard', seeded(i)); return performance.now() - t0; };
      const b = botMove(v, id, 'hard', rng);
      // On a busy machine a run can stall on the scheduler; a move counts as slow only when
      // every one of up to six runs of it is slow.
      if (s.phase === 'play') {
        let best = Math.min(time(), time(), time());
        for (let k = 0; k < 3 && best >= 100; k++) best = Math.min(best, time());
        worst = Math.max(worst, best); n++;
      }
      s = rules.apply(s, id, b.move, { rng, now: 0 });
    }
  }
  assert.ok(n > 20);
  assert.ok(worst < 100, `hard move ${worst.toFixed(0)} ms`);
});

test('bot strength: hard team beats easy team', () => {
  const N = 16;
  let hard = 0;
  for (let g = 0; g < N; g++) {
    const hardTeam = g % 2;
    const s = playGame(7000 + g, id => (P.indexOf(id) % 2 === hardTeam ? 'hard' : 'easy'), { opts: { hands: 12 } });
    const r = rules.result(s);
    if (!r.draw && P.indexOf(r.winners[0]) % 2 === hardTeam) hard++;
  }
  console.log(`hard team vs easy team: won ${hard}/${N}`);
  assert.ok(hard / N >= 0.6, `hard won ${hard}/${N}`);
});
