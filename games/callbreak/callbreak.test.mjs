import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { legalCards, trickWinnerIndex, roundPoints10, quickBid, TRICK_MS, ROUND_MS } from './index.js';
import { botMove, estimateTricks, learnedBid } from './bot.js';
import { makeDeck } from '../cards/deck.js';
import fs from 'node:fs';

const P = ['a', 'b', 'c', 'd'];
function seeded(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const start = (opts = {}, seed = 1) => rules.setup({ players: P, options: opts, rng: seeded(seed), now: 0 });
const deepFreeze = o => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const cur = s => rules.actors(s)[0];
const tr = (...cs) => cs.map((c, i) => ({ p: P[i], c }));

// Plays a whole game with bots; `diff(id)` picks the difficulty. Checks the hidden-hand rule on every step.
function playGame(seed, diff, { check = false, opts = { rounds: 3 }, mc } = {}) {
  const rng = seeded(seed);
  let s = rules.setup({ players: P, options: opts, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over') {
    if (check) assertHidden(s);
    if (s.phase === 'trick' || s.phase === 'roundEnd') { s = rules.onDeadline(s, { rng, now: 0 }); continue; }
    const id = cur(s);
    const b = botMove(rules.view(s, id), id, diff(id), rng, { mc });
    assert.equal(rules.validate(s, id, b.move), null, `bot move legal: ${JSON.stringify(b.move)}`);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    if (++steps > 2000) throw new Error('runaway');
  }
  return s;
}

function assertHidden(s) {
  for (const viewer of [...P, null]) {
    const v = rules.view(s, viewer);
    const json = JSON.stringify(v);
    for (const id of P) {
      if (id === viewer) { assert.deepEqual(v.hand, s.hands[id]); continue; }
      for (const c of s.hands[id]) {
        // A card in another hand must not appear anywhere in this view (played cards are elsewhere).
        assert.ok(!v.hand || !v.hand.includes(c));
      }
    }
    if (viewer === null) assert.equal(v.hand, null);
    assert.ok(!('hands' in v) && !json.includes('"hands"'));
    const shown = new Set([...(v.hand || []), ...v.trick.map(t => t.c), ...v.tricks.flatMap(t => t.cards.map(x => x.c))]);
    const visible = (json.match(/"(10|[2-9JQKA])[SHDC]"/g) || []).map(x => x.slice(1, -1));
    for (const c of visible) assert.ok(shown.has(c), `only own hand and played cards are in the view (${c})`);
    assert.equal(Object.values(v.handCounts).reduce((a, b) => a + b, 0), P.reduce((n, id) => n + s.hands[id].length, 0));
  }
}

test('setup: deal, options, dealer and redeal rule', () => {
  const s = start();
  assert.equal(s.rounds, 5); assert.equal(s.turnMs, 30000); assert.equal(s.phase, 'bid');
  assert.equal(start({ rounds: 3, turnSeconds: 15 }).rounds, 3);
  assert.equal(start({ rounds: 4, turnSeconds: 'x' }).turnMs, 30000);
  const all = P.flatMap(id => s.hands[id]);
  assert.equal(all.length, 52); assert.deepEqual([...all].sort(), makeDeck().sort());
  for (let seed = 1; seed < 80; seed++) {
    const t = start({}, seed);
    for (const id of P) {
      assert.ok(t.hands[id].some(c => c.endsWith('S')), 'every hand has a spade');
      assert.ok(t.hands[id].some(c => /^[JQKA]/.test(c)), 'every hand has a face card');
    }
  }
  assert.equal(P[(s.dealer + 1) % 4], cur(s), 'left of dealer bids first');
  assert.deepEqual(start({}, 9), start({}, 9));
  assert.throws(() => rules.setup({ players: ['a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
  assert.throws(() => rules.setup({ players: ['a', 'a', 'b', 'c'], options: {}, rng: seeded(), now: 0 }));
});

test('legal cards: follow, overtake, trump, overtrump', () => {
  const hand = ['3H', '9H', 'KH', '4S', 'QS', '2C'];
  assert.deepEqual(legalCards(hand, []), hand);
  assert.deepEqual(legalCards(hand, tr('10H')), ['KH'], 'must beat the led suit when able');
  assert.deepEqual(legalCards(hand, tr('AH')), ['3H', '9H', 'KH'], 'any of the suit when unable to beat');
  assert.deepEqual(legalCards(hand, tr('5H', '2S')), ['3H', '9H', 'KH'], 'trumped trick: any card of the led suit');
  assert.deepEqual(legalCards(hand, tr('5D')), ['4S', 'QS'], 'void: must trump');
  assert.deepEqual(legalCards(hand, tr('5D', '10S')), ['QS'], 'must overtrump when able');
  assert.deepEqual(legalCards(hand, tr('5D', 'KS')), hand, 'cannot overtrump: any card');
  assert.deepEqual(legalCards(['2D', '3D'], tr('5C')), ['2D', '3D']);
  assert.deepEqual(legalCards(hand, tr('JS')), ['QS'], 'spade led: must beat');
  assert.equal(trickWinnerIndex(tr('5H', 'KH', '2S', 'AH')), 2);
  assert.equal(trickWinnerIndex(tr('5H', 'KD', 'AC', '9H')), 3);
  assert.equal(trickWinnerIndex(tr('5H', '3S', '9S', 'AH')), 2);
  assert.equal(roundPoints10(3, 5), 32); assert.equal(roundPoints10(4, 3), -40); assert.equal(roundPoints10(2, 2), 20);
});

test('bidding and play flow, scoring and hidden hands every phase', () => {
  const s = playGame(3, () => 'medium', { check: true });
  assert.equal(s.history.length, 3);
  for (const h of s.history) {
    assert.equal(Object.values(h.won).reduce((a, b) => a + b, 0), 13);
    for (const id of P) assert.equal(h.points10[id], roundPoints10(h.bids[id], h.won[id]));
  }
  for (const id of P) assert.equal(s.totals10[id], s.history.reduce((n, h) => n + h.points10[id], 0));
  const r = rules.result(s);
  const best = Math.max(...Object.values(r.scores));
  if (!r.draw) assert.equal(r.scores[r.winners[0]], best);
  assert.equal(rules.deadline(s), null); assert.deepEqual(rules.actors(s), []);
  assert.equal(rules.validate(s, 'a', { type: 'bid', n: 3 }), 'game-over');
});

test('trick pause and round summary timers', () => {
  const rng = seeded(4);
  let s = rules.setup({ players: P, options: {}, rng, now: 0 });
  for (let i = 0; i < 4; i++) s = rules.apply(s, cur(s), { type: 'bid', n: 2 }, { rng, now: 10 });
  assert.equal(s.phase, 'play'); assert.equal(s.deadlineAt, 10 + 30000);
  for (let i = 0; i < 4; i++) { const id = cur(s); s = rules.apply(s, id, { type: 'play', card: legalCards(s.hands[id], s.trick)[0] }, { rng, now: 20 }); }
  assert.equal(s.phase, 'trick'); assert.equal(s.deadlineAt, 20 + TRICK_MS); assert.deepEqual(rules.actors(s), []);
  const w = s.trickWinner;
  s = rules.onDeadline(s, { rng, now: 30 });
  assert.equal(s.phase, 'play'); assert.equal(cur(s), w); assert.equal(s.won[w], 1);
  // timeouts play for the player
  while (s.phase !== 'roundEnd') s = rules.onDeadline(s, { rng, now: 40 });
  assert.equal(s.deadlineAt, 40 + ROUND_MS);
  s = rules.onDeadline(s, { rng, now: 50 });
  assert.equal(s.round, 2); assert.equal(s.phase, 'bid');
  // timed-out bid uses the quick estimate
  const id = cur(s);
  const t = rules.onDeadline(s, { rng, now: 60 });
  assert.equal(t.bids[id], quickBid(s.hands[id]));
});

test('hostile input', () => {
  const s = deepFreeze(start());
  const id = cur(s);
  const other = P.find(x => x !== id);
  const bad = [null, 5, 'bid', [], {}, { type: 'bid' }, { type: 'bid', n: 0 }, { type: 'bid', n: 9 }, { type: 'bid', n: 2.5 },
    { type: 'bid', n: '3' }, { type: 'bid', n: 3, x: 1 }, { type: 'play', card: s.hands[id][0] }, { type: 'nope' }, { type: '__proto__' }];
  const codes = bad.map(m => rules.validate(s, id, m));
  assert.ok(codes.every(c => typeof c === 'string'), JSON.stringify(codes));
  assert.equal(rules.validate(s, other, { type: 'bid', n: 3 }), 'not-your-turn');
  assert.equal(rules.validate(s, 'zz', { type: 'bid', n: 3 }), 'not-a-player');
  assert.equal(rules.validate(s, id, { type: 'bid', n: 3 }), null);
  let p = s;
  for (let i = 0; i < 4; i++) p = rules.apply(p, cur(p), { type: 'bid', n: 3 }, { rng: seeded(), now: 0 });
  const pid = cur(p);
  const notMine = P.filter(x => x !== pid).flatMap(x => p.hands[x])[0];
  assert.equal(rules.validate(p, pid, { type: 'play', card: notMine }), 'not-in-hand');
  assert.equal(rules.validate(p, pid, { type: 'play', card: 'ZZ' }), 'bad-card');
  assert.equal(rules.validate(p, pid, { type: 'play', card: 'JK' }), 'bad-card');
  assert.equal(rules.validate(p, pid, { type: 'play', card: ['AS'] }), 'bad-card');
  assert.equal(rules.validate(p, pid, { type: 'bid', n: 3 }), 'wrong-phase');
  // an illegal card gets a specific reason
  p = rules.apply(p, pid, { type: 'play', card: legalCards(p.hands[pid], [])[0] }, { rng: seeded(), now: 0 });
  const nid = cur(p);
  const illegal = p.hands[nid].find(c => !legalCards(p.hands[nid], p.trick).includes(c));
  if (illegal) assert.match(rules.validate(p, nid, { type: 'play', card: illegal }), /^must-/);
});

test('purity: no mutation, JSON round trip, deterministic', () => {
  const rng = seeded(8);
  let s = rules.setup({ players: P, options: {}, rng, now: 0 });
  for (let i = 0; i < 40; i++) {
    const before = JSON.stringify(s);
    deepFreeze(s);
    const next = s.phase === 'trick' || s.phase === 'roundEnd' ? rules.onDeadline(s, { rng, now: i }) : rules.onDeadline(s, { rng, now: i });
    assert.equal(JSON.stringify(s), before);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    s = next;
  }
});

test('removePlayer: seat is played automatically, last one standing wins', () => {
  const rng = seeded(5);
  let s = rules.setup({ players: P, options: { rounds: 3 }, rng, now: 0 });
  const id = cur(s);
  s = rules.removePlayer(s, id, { rng, now: 0 });
  assert.notEqual(cur(s), id, 'left player bid at once');
  assert.equal(rules.validate(s, id, { type: 'bid', n: 2 }), 'player-left');
  assert.ok(rules.view(s, 'a').left.includes(id));
  s = rules.removePlayer(s, P.find(x => x !== id && x !== cur(s)), { rng, now: 0 });
  assert.notEqual(s.phase, 'over');
  const stay = P.filter(x => !s.left.includes(x));
  s = rules.removePlayer(s, stay[0], { rng, now: 0 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, [stay[1]]);
  assert.equal(rules.removePlayer(s, stay[1], { rng, now: 0 }), s);
});

test('bot: learned bid model, legal moves, speed', () => {
  const pol = JSON.parse(fs.readFileSync(new URL('./policy.json', import.meta.url)));
  assert.equal(pol.weights.length, 13);
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60000);
  const strong = ['AS', 'KS', 'QS', 'JS', '10S', '9S', 'AH', 'KH', 'AD', 'KD', 'AC', '2C', '3C'];
  const weak = ['2S', '3H', '4H', '5H', '6D', '7D', '8D', '2C', '4C', '5C', '6C', '9H', 'JD'];
  assert.ok(estimateTricks(strong) > 7 && estimateTricks(weak) < 1.5);
  assert.equal(learnedBid(strong), 8); assert.equal(learnedBid(weak), 1);
  // speed of the hard bot on the first card of a round (most candidates)
  const rng = seeded(2);
  let s = rules.setup({ players: P, options: {}, rng, now: 0 });
  for (let i = 0; i < 4; i++) s = rules.apply(s, cur(s), { type: 'bid', n: 3 }, { rng, now: 0 });
  let worst = 0;
  for (let k = 0; k < 8; k++) {
    const id = cur(s);
    const t0 = performance.now();
    const b = botMove(rules.view(s, id), id, 'hard', rng);
    worst = Math.max(worst, performance.now() - t0);
    s = rules.apply(s, id, b.move, { rng, now: 0 });
    if (s.phase === 'trick') s = rules.onDeadline(s, { rng, now: 0 });
  }
  assert.ok(worst < 150, `hard move ${worst.toFixed(0)} ms`);
  assert.equal(botMove(rules.view(s, P.find(x => x !== cur(s))), P.find(x => x !== cur(s)), 'hard', rng), null);
});

// Hard with a fixed sample count instead of the ~100 ms time budget: reproducible and quick.
const MC = { samples: 60, budgetMs: Infinity };

test('bot strength: hard beats easy-only tables; medium beats easy', () => {
  const N = 24;
  let hardWins = 0; let hardPts = 0; let easyPts = 0; let medWins = 0;
  for (let g = 0; g < N; g++) {
    const seat = P[g % 4];
    const s = playGame(1000 + g, id => (id === seat ? 'hard' : 'easy'), { mc: MC });
    const r = rules.result(s);
    if (r.winners.includes(seat)) hardWins++;
    hardPts += r.scores[seat];
    easyPts += P.filter(x => x !== seat).reduce((n, x) => n + r.scores[x], 0) / 3;
    const m = rules.result(playGame(5000 + g, id => (id === seat ? 'medium' : 'easy')));
    if (m.winners.includes(seat)) medWins++;
  }
  console.log(`hard vs 3 easy: won ${hardWins}/${N} games, mean total ${(hardPts / N).toFixed(2)} vs easy ${(easyPts / N).toFixed(2)}; medium vs 3 easy: ${medWins}/${N}`);
  assert.ok(hardWins / N > 0.35, `hard win rate ${hardWins}/${N} (fair share 25 percent)`);
  assert.ok(hardPts > easyPts + 2 * N);
  assert.ok(medWins / N > 0.3);
});

test('bot strength: hard beats medium-only tables', () => {
  const N = 100;
  let wins = 0; let hardPts = 0; let medPts = 0;
  for (let g = 0; g < N; g++) {
    const seat = P[g % 4];
    const r = rules.result(playGame(20000 + g, id => (id === seat ? 'hard' : 'medium'), { mc: MC }));
    if (r.winners.includes(seat)) wins++;
    hardPts += r.scores[seat];
    medPts += P.filter(x => x !== seat).reduce((n, x) => n + r.scores[x], 0) / 3;
  }
  console.log(`hard vs 3 medium: won ${wins}/${N} games, mean total ${(hardPts / N).toFixed(2)} vs medium ${(medPts / N).toFixed(2)}`);
  assert.ok(wins / N > 0.3, `hard win rate ${wins}/${N} (fair share 25 percent)`);
  assert.ok(hardPts / N > medPts / N + 0.5, `mean total ${hardPts / N} vs ${medPts / N}`);
});

test('option maxBid: 8 by default, 13 allows calls up to 13', () => {
  const s = start();
  assert.equal(s.maxBid, 8); assert.equal(rules.view(s, cur(s)).maxBid, 8);
  assert.equal(rules.validate(s, cur(s), { type: 'bid', n: 9 }), 'bad-bid');
  const h = start({ maxBid: 13 });
  assert.equal(rules.view(h, cur(h)).maxBid, 13);
  assert.equal(rules.validate(h, cur(h), { type: 'bid', n: 13 }), null);
  assert.equal(rules.validate(h, cur(h), { type: 'bid', n: 14 }), 'bad-bid');
  assert.equal(start({ maxBid: 10 }).maxBid, 8);
  // a made call of 11 scores 11 plus 0.1 per extra trick
  assert.equal(roundPoints10(11, 12), 111);
  assert.equal(roundPoints10(11, 10), -110);
});
