import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { legalCards, teamHand, quickBid, teamOf } from './index.js';
import { botMove, nilRisk } from './bot.js';
import { makeDeck } from '../cards/deck.js';

const P = ['a', 'b', 'c', 'd'];
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const start = (opts = {}, seed = 1) => rules.setup({ players: P, options: opts, rng: seeded(seed), now: 0 });
const freeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const isWait = s => s.phase === 'trick' || s.phase === 'roundEnd';
const FAST = { samples: 6, budgetMs: Infinity };
const cur = s => rules.actors(s)[0];

function assertHidden(s) {
  for (const viewer of [...P, null]) {
    const v = rules.view(s, viewer);
    assert.ok(!('hands' in v));
    const open = new Set([...(v.hand || []), ...v.trick.map(t => t.c), ...v.tricks.flatMap(t => t.cards.map(x => x.c))]);
    for (const c of JSON.stringify(v).match(/"(10|[2-9JQKA])[SHDC]"/g) || []) assert.ok(open.has(c.slice(1, -1)), `hidden card ${c}`);
    for (const id of P) if (id !== viewer) for (const c of s.hands[id]) assert.ok(!(v.hand || []).includes(c));
    if (viewer === null) assert.equal(v.hand, null);
  }
}

function playGame(seed, diff, { check = false, opts = { target: 250 } } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players: P, options: opts, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over') {
    if (check) { assertHidden(s); freeze(s); }
    if (isWait(s)) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = cur(s);
    const b = botMove(rules.view(s, id), id, diff(id), rng, { mc: FAST });
    assert.equal(rules.validate(s, id, b.move), null, `bot move legal: ${JSON.stringify(b.move)}`);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    assert.ok(++steps < 6000);
  }
  return s;
}

test('setup: full deal, options, left of dealer bids first', () => {
  const s = start();
  assert.equal(s.target, 500); assert.equal(s.blindNil, 'off'); assert.equal(s.phase, 'bid');
  assert.deepEqual(P.flatMap(id => s.hands[id]).sort(), makeDeck().sort());
  assert.equal(cur(s), P[(s.dealer + 1) % 4]);
  assert.equal(start({ target: 1, blindNil: true }).target, 500);
  assert.equal(start({ blindNil: true }).blindNil, 'off');
  assert.deepEqual(start({}, 8), start({}, 8));
  assert.throws(() => rules.setup({ players: ['a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
  assert.equal(teamOf(0), teamOf(2));
});

test('legal cards: follow suit, spades broken', () => {
  const hand = ['2S', 'KS', '3H', '9C'];
  assert.deepEqual(legalCards(hand, []), ['3H', '9C']);
  assert.deepEqual(legalCards(hand, [], true), hand);
  assert.deepEqual(legalCards(['2S', 'KS'], []), ['2S', 'KS']);
  assert.deepEqual(legalCards(hand, [{ p: 'a', c: '4H' }]), ['3H']);
  assert.deepEqual(legalCards(hand, [{ p: 'a', c: '4D' }]), hand);
});

test('team scoring: contract, bags, penalty, nil', () => {
  const p = (bid, won, blind = false) => ({ bid, won, blind });
  assert.deepEqual([teamHand([p(4, 4), p(3, 3)]).points, teamHand([p(4, 4), p(3, 3)]).bags], [70, 0]);
  assert.equal(teamHand([p(4, 6), p(3, 3)]).points, 72);
  assert.equal(teamHand([p(4, 2), p(3, 3)]).points, -70);
  assert.equal(teamHand([p(0, 0), p(5, 5)]).points, 150);
  const failed = teamHand([p(0, 2), p(5, 5)]);
  assert.deepEqual([failed.points, failed.bags], [-100 + 50 + 2, 2]);
  assert.equal(teamHand([p(0, 1), p(5, 4)]).points, -100 - 50 + 1, 'nil tricks do not help the contract');
  assert.equal(teamHand([p(0, 0, true), p(5, 5)]).points, 250);
  assert.equal(teamHand([p(0, 1, true), p(5, 5)]).points, -149);
  const pen = teamHand([p(4, 6), p(3, 3)], 9);
  assert.deepEqual([pen.points, pen.bags, pen.penalty], [-28, 1, 100]);
});

test('bidding and playing are validated', () => {
  let s = start();
  const id = cur(s);
  const other = P.find(x => x !== id);
  for (const [who, move, code] of [
    [id, null, 'bad-move'], [id, { type: 'bid' }, 'bad-move'], [id, { type: 'bid', n: 14 }, 'bad-bid'], [id, { type: 'bid', n: -1 }, 'bad-bid'],
    [id, { type: 'bid', n: 1.5 }, 'bad-bid'], [id, { type: 'bid', n: '2' }, 'bad-bid'], [id, { type: 'bid', n: 0, blind: true }, 'no-blind-nil'],
    [id, { type: 'look' }, 'wrong-phase'], [id, { type: 'play', card: s.hands[id][0] }, 'wrong-phase'],
    [other, { type: 'bid', n: 2 }, 'not-your-turn'], ['zz', { type: 'bid', n: 2 }, 'not-a-player'],
  ]) assert.equal(rules.validate(s, who, move), code, JSON.stringify(move));
  for (let i = 0; i < 4; i++) s = rules.apply(s, cur(s), { type: 'bid', n: 3 }, { now: 0 });
  assert.equal(s.phase, 'play');
  const lead = cur(s);
  assert.equal(rules.validate(s, lead, { type: 'play', card: 'ZZ' }), 'bad-card');
  const spade = s.hands[lead].find(c => c.endsWith('S'));
  if (spade && s.hands[lead].some(c => !c.endsWith('S'))) assert.equal(rules.validate(s, lead, { type: 'play', card: spade }), 'spades-not-broken');
});

test('blind nil: cards stay face down until the choice', () => {
  const base = start({ blindNil: 'on' });
  assert.equal(rules.view(base, 'a').handHidden, false, 'level scores: not open');
  // Put the team of the first bidder 150 behind and deal the next hand.
  const rng = seeded(2);
  const dealer = 3; // next dealer is seat 0, first bidder seat 1 (team 1)
  const s = rules.onDeadline({ ...base, dealer, phase: 'roundEnd', totals: [200, 50], round: 1 }, { rng, now: 0 });
  assert.equal(cur(s), 'b');
  const v = rules.view(s, 'b');
  assert.deepEqual([v.hand, v.blindChoice, v.handHidden], [[], true, true]);
  assert.equal(rules.view(s, 'd').blindChoice, false);
  assert.deepEqual(rules.view(s, 'd').hand, []);
  assert.equal(rules.view(s, 'a').hand.length, 13);
  assertHidden(s);
  assert.equal(rules.validate(s, 'b', { type: 'bid', n: 3 }), 'look-first');
  assert.equal(rules.validate(s, 'b', { type: 'bid', n: 2, blind: true }), 'no-blind-nil');
  const looked = rules.apply(s, 'b', { type: 'look' }, { now: 0 });
  assert.equal(rules.view(looked, 'b').hand.length, 13);
  assert.equal(rules.validate(looked, 'b', { type: 'bid', n: 0, blind: true }), 'no-blind-nil');
  const blind = rules.apply(s, 'b', { type: 'bid', n: 0, blind: true }, { now: 0 });
  assert.equal(rules.view(blind, 'b').hand.length, 13);
  assert.equal(blind.blind.b, true);
  assert.equal(botMove(rules.view(s, 'b'), 'b', 'hard', rng).move.type, 'look');
  const late = rules.onDeadline(s, { rng, now: 1 });
  assert.ok(late.bids.b >= 1);
});

test('full games end at the target with a winning pair', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const s = playGame(seed, () => 'medium', { check: seed === 1 });
    const r = rules.result(s);
    assert.ok(s.totals.some(t => t >= 250 || t <= -200));
    assert.equal(r.winners.length, 2);
    assert.equal(Math.abs(P.indexOf(r.winners[0]) - P.indexOf(r.winners[1])), 2);
    assert.equal(r.scores[r.winners[0]], Math.max(...s.totals));
    assert.equal(rules.validate(s, 'a', { type: 'bid', n: 1 }), 'game-over');
    assert.equal(rules.deadline(s), null);
  }
  assert.deepEqual(playGame(5, () => 'medium'), playGame(5, () => 'medium'));
});

test('timeouts play a whole game by themselves', () => {
  const rng = seeded(3);
  let s = rules.setup({ players: P, options: { target: 250 }, rng, now: 0 });
  let now = 0;
  for (let i = 0; s.phase !== 'over'; i++) {
    assert.ok(i < 5000);
    now = rules.deadline(s);
    s = rules.onDeadline(s, { rng, now });
  }
  assert.ok(rules.result(s));
  assert.ok(quickBid(['AS', 'KS', 'QS', 'JS', '10S', '9S', '2H', '3H', '4H', '2C', '3C', '2D', '3D']) >= 5);
  assert.ok(nilRisk(['AS', 'KS', 'AH', 'AD', 'AC']) > nilRisk(['2S', '2H', '3D', '4C', '3C']));
});

test('leaving: the seat is played; a team with nobody left loses', () => {
  const rng = seeded(6);
  let s = start({ target: 250 }, 6);
  s = rules.removePlayer(s, cur(s), { rng, now: 0 });
  assert.ok(cur(s) && !s.left.includes(cur(s)));
  let t = rules.removePlayer(start(), 'a', { rng, now: 0 });
  t = rules.removePlayer(t, 'c', { rng, now: 0 });
  assert.deepEqual(rules.result(t).winners, ['b', 'd']);
  let u = rules.removePlayer(start(), 'a', { rng, now: 0 });
  u = rules.removePlayer(u, 'b', { rng, now: 0 });
  assert.equal(u.phase === 'over', false);
  u = rules.removePlayer(u, 'c', { rng, now: 0 });
  assert.deepEqual(rules.result(u).winners, ['b', 'd']);
});

test('bots answer within 100 ms', () => {
  const rng = seeded(31);
  let s = start({}, 31);
  const times = [];
  for (let i = 0; i < 50; i++) {
    if (isWait(s)) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = cur(s);
    const t0 = performance.now();
    const b = botMove(rules.view(s, id), id, 'hard', rng);
    times.push(performance.now() - t0);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
  }
  // The search stops on a time budget; the median keeps a busy test machine from failing this.
  times.sort((x, y) => x - y);
  const median = times[times.length >> 1];
  assert.ok(median < 100, `median hard move ${median.toFixed(0)} ms`);
});

test('a hard team beats random play over whole games', () => {
  let wins = 0;
  for (let g = 0; g < 3; g++) {
    const rng = seeded(200 + g);
    let s = rules.setup({ players: P, options: { target: 250 }, rng, now: 0 });
    while (s.phase !== 'over') {
      if (isWait(s)) { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
      const id = cur(s);
      const v = rules.view(s, id);
      let move;
      if (P.indexOf(id) % 2 === 0) move = botMove(v, id, 'hard', rng, { mc: { samples: 8, budgetMs: Infinity } }).move;
      else if (v.phase === 'bid') move = { type: 'bid', n: 1 + Math.floor(rng() * 4) };
      else move = { type: 'play', card: v.legal[Math.floor(rng() * v.legal.length)] };
      s = rules.apply(s, id, move, { rng, now: 0 });
    }
    if (rules.result(s).winners.includes('a')) wins++;
  }
  assert.ok(wins >= 2, `${wins} of 3`);
});
