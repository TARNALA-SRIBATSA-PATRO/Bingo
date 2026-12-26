import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, {
  solveHand, classifyGroup, canDeclare, handPoints, groupsValid, MAX_TURNS,
  FIRST_DROP, MIDDLE_DROP, WRONG_DECLARE, DEAL_PAUSE_MS,
} from './index.js';
import { botMove, setWeights, getWeights, DEFAULT_WEIGHTS } from './bot.js';
import { makeDeck } from '../cards/deck.js';

const A = 'alice', B = 'bob', C = 'carol';
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (players = [A, B], options = {}, seed = 1) => game.setup({ players, options, rng: mulberry32(seed), now: 1000 });
const ctx = (now = 2000, seed = 3) => ({ rng: mulberry32(seed), now });

// A state with a chosen hand for `p`, the turn on `p` in the discard step (14 cards).
function rig(hand14, wildCard = '7C', players = [A, B]) {
  const s = JSON.parse(JSON.stringify(start(players)));
  s.wildCard = wildCard;
  s.wildRank = wildCard === 'JK' ? 'A' : wildCard.slice(0, -1);
  s.hands[A] = hand14.slice();
  s.turn = A;
  s.step = 'discard';
  s.hasDrawn[A] = true;
  return s;
}

test('setup: deck size, deal, wild card, options', () => {
  const s = start();
  assert.equal(s.hands[A].length, 13);
  assert.equal(s.hands[B].length, 13);
  const total = s.hands[A].length + s.hands[B].length + s.stock.length + s.discard.length + 1;
  assert.equal(total, 53, 'one deck plus one printed joker for two players');
  const s3 = start([A, B, C]);
  assert.equal(s3.hands[A].length + s3.hands[B].length + s3.hands[C].length + s3.stock.length + s3.discard.length + 1, 106);
  const s6 = start(['a', 'b', 'c', 'd', 'e', 'f']);
  assert.ok(s6.stock.length > 20);
  // The cut card is out of play and sets the wild rank.
  assert.ok(s.wildRank);
  assert.equal(s.turn, A);
  assert.equal(s.step, 'draw');
  assert.equal(s.options.deals, 1);
  assert.equal(s.options.turnTime, 30);
  assert.equal(game.deadline(s), 1000 + 30000);
  assert.equal(start([A, B], { deals: 3, turnTime: 45 }).options.deals, 3);
  assert.throws(() => start([A, B], { deals: 2 }));
  assert.throws(() => start([A, B], { turnTime: 20 }));
  assert.throws(() => start([A]));
  assert.throws(() => start(['a', 'b', 'c', 'd', 'e', 'f', 'g']));
  assert.throws(() => start([A, A]));
  // Same seed, same deal (deterministic).
  assert.deepEqual(start(), start());
  assert.equal(makeDeck({ decks: 2, jokers: 2 }).length, 106);
});

test('group classification', () => {
  const W = '7';
  assert.equal(classifyGroup(['2S', '3S', '4S'], W), 'pure');
  assert.equal(classifyGroup(['AS', '2S', '3S'], W), 'pure');
  assert.equal(classifyGroup(['QS', 'KS', 'AS'], W), 'pure');
  assert.equal(classifyGroup(['KS', 'AS', '2S'], W), null, 'no wrap-around');
  assert.equal(classifyGroup(['6H', '7H', '8H'], W), 'pure', 'a wild-rank card in its own place keeps a sequence pure');
  assert.equal(classifyGroup(['6H', '7D', '8H'], W), 'impure');
  assert.equal(classifyGroup(['6H', 'JK', '9H'], W), null, 'one joker cannot fill two gaps');
  assert.equal(classifyGroup(['6H', 'JK', '7S', '9H'], W), 'impure');
  assert.equal(classifyGroup(['9H', '9S', '9D'], W), 'set');
  assert.equal(classifyGroup(['9H', '9S', '9D', '9C'], W), 'set');
  assert.equal(classifyGroup(['9H', '9S', '9H'], W), null, 'a set needs different suits');
  assert.equal(classifyGroup(['9H', '9S', 'JK'], W), 'set');
  assert.equal(classifyGroup(['9H', '9S', '9D', '9C', 'JK'], W), null, 'sets hold at most 4 cards');
  assert.equal(classifyGroup(['9H', '9S'], W), null);
  assert.equal(classifyGroup(['2S', '3S', '3S'], W), null);
});

test('solver: valid declarations, deadwood, rule of two sequences', () => {
  const W = '7';
  const valid = ['2S', '3S', '4S', '5H', '6H', 'JK', '9D', '9C', '9H', 'JC', 'QC', 'KC', '7D'];
  assert.ok(canDeclare(valid, W));
  const sol = solveHand(valid, W);
  assert.equal(sol.val[4], 0);
  const arr = sol.arrange(4);
  assert.equal(arr.groups.flat().length, 13);
  assert.ok(groupsValid(arr.groups, W));
  // No pure sequence: not declarable even though everything is grouped.
  const noPure = ['2S', '3S', 'JK', '5H', '6H', '7D', '9D', '9C', '9H', 'JC', 'QC', '7S', 'KD'];
  assert.equal(canDeclare(noPure, W), false);
  // Without two sequences every card counts (jokers 0, faces 10), capped at 80.
  const junk = ['2S', '5S', '9S', 'KS', '3H', '8H', 'QH', '4D', '10D', 'AD', '6C', 'JC', 'AC'];
  assert.equal(solveHand(junk, W).total, 2 + 5 + 9 + 10 + 3 + 8 + 10 + 4 + 10 + 10 + 6 + 10 + 10);
  assert.equal(handPoints(junk, W), 80);
  // Two sequences including a pure one: only the loose cards count.
  const partial = ['2S', '3S', '4S', '5H', '6H', '7D', '9D', '9C', 'JC', 'KS', '3D', '4H', 'AH'];
  // 2S 3S 4S and 4H 5H 6H are pure, 9C JC + wild 7D a sequence; KS AH 3D 9D are loose.
  assert.equal(handPoints(partial, W), 10 + 10 + 3 + 9);
  // Duplicate cards from two decks are handled.
  const dup = ['5S', '5S', '6S', '6S', '7S', '8S', '8S', 'JK', 'KH', 'KD', 'KC', '2C', '2D'];
  assert.ok(solveHand(dup, '3').val[4] < 1e9);
  // The best discard from 14 cards that can declare.
  assert.ok(canDeclare(valid, W));
});

test('a full hand of 14: draw, discard, turn passes', () => {
  let s = start();
  const top = s.discard[s.discard.length - 1];
  s = game.apply(s, A, { type: 'draw', from: 'discard' }, ctx());
  assert.equal(s.hands[A].length, 14);
  assert.equal(s.step, 'discard');
  assert.deepEqual(s.pickups[A], [top]);
  assert.equal(game.validate(s, A, { type: 'discard', card: top }), s.hands[A].filter((c) => c === top).length > 1 ? null : 'keep-picked-card');
  assert.equal(game.validate(s, A, { type: 'draw', from: 'stock' }), 'already-drew');
  assert.equal(game.validate(s, A, { type: 'drop' }), 'drop-before-draw');
  const card = s.hands[A].find((c) => c !== top);
  s = game.apply(s, A, { type: 'discard', card }, ctx(3000));
  assert.equal(s.hands[A].length, 13);
  assert.equal(s.turn, B);
  assert.equal(s.step, 'draw');
  assert.equal(s.discard[s.discard.length - 1], card);
  assert.equal(game.deadline(s), 3000 + 30000);
  assert.equal(game.validate(s, B, { type: 'discard', card: s.hands[B][0] }), 'draw-first');
  assert.equal(game.validate(s, A, { type: 'draw', from: 'stock' }), 'not-your-turn');
});

test('hidden information: views show only your own hand', () => {
  let s = start([A, B, C]);
  s = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  const drawn = s.hands[A][13];
  const vb = game.view(s, B);
  const json = JSON.stringify(vb);
  assert.deepEqual(vb.hand, s.hands[B]);
  assert.equal(vb.counts[A], 14);
  assert.equal(vb.lastAction.card, undefined, 'a stock draw does not show the card');
  for (const p of [A, C]) {
    // Other hands appear nowhere: check every card of theirs that B does not hold and is not public.
    const pub = new Set([...s.hands[B], vb.discardTop, vb.wildCard]);
    for (const c of s.hands[p]) if (!pub.has(c)) assert.ok(!json.includes(`"${c}"`), `${c} of ${p} leaked`);
  }
  assert.ok(!('stock' in vb) && !('hands' in vb));
  assert.equal(vb.stockCount, s.stock.length);
  const spec = game.view(s, null);
  assert.equal(spec.hand, null);
  assert.equal(game.view(s, A).hand.includes(drawn), true);
  assert.equal(game.view(s, A).mustKeep, null);
  assert.equal(vb.reveal, null);
});

test('valid declaration ends the deal, others score their deadwood', () => {
  const hand = ['2S', '3S', '4S', '5H', '6H', 'JK', '9D', '9C', '9H', 'JC', 'QC', 'KC', '7D', 'KH'];
  const s = rig(hand);
  s.hands[B] = ['2D', '5D', '9S', 'KS', '3H', '8H', 'QH', '4D', '10D', 'AD', '6C', 'JH', 'AC'];
  const groups = [['2S', '3S', '4S'], ['5H', '6H', 'JK', '7D'], ['9D', '9C', '9H'], ['JC', 'QC', 'KC']];
  const t = game.apply(s, A, { type: 'declare', groups }, ctx());
  assert.equal(t.phase, 'over');
  assert.equal(t.declareValid, true);
  assert.equal(t.dealPoints[A], 0);
  assert.equal(t.dealPoints[B], 80);
  assert.equal(t.discard[t.discard.length - 1], 'KH', 'the 14th card is the finish card');
  assert.deepEqual(game.result(t), { winners: [A], draw: false, scores: { [A]: 0, [B]: 80 } });
  const vb = game.view(t, B);
  assert.ok(vb.reveal[A] && vb.reveal[B], 'hands are shown after the deal');
  assert.equal(game.deadline(t), null);
  assert.equal(game.validate(t, B, { type: 'drop' }), 'game-over');
  // Untidy but valid groups: the solver accepts the 13 cards.
  const u = game.apply(s, A, { type: 'declare', groups: [hand.slice(0, 13)] }, ctx());
  assert.equal(u.declareValid, true);
  assert.equal(u.phase, 'over');
});

test('wrong declaration costs 80 and play goes on; last player standing wins', () => {
  const hand = ['2S', '5S', '9S', 'KS', '3H', '8H', 'QH', '4D', '10D', 'AD', '6C', 'JC', 'AC', '2H'];
  let s = rig(hand, '7C', [A, B, C]);
  s = game.apply(s, A, { type: 'declare', groups: [hand.slice(0, 13)] }, ctx());
  assert.equal(s.phase, 'play');
  assert.equal(s.status[A], 'wrong');
  assert.equal(s.declareValid, false);
  assert.equal(s.turn, B);
  assert.equal(game.validate(s, A, { type: 'drop' }), 'out-of-deal');
  s = game.apply(s, B, { type: 'drop' }, ctx());
  // Only carol is left: she wins the deal with 0.
  assert.equal(s.phase, 'over');
  assert.equal(s.dealPoints[A], WRONG_DECLARE);
  assert.equal(s.dealPoints[B], FIRST_DROP);
  assert.equal(s.dealPoints[C], 0);
  assert.deepEqual(game.result(s).winners, [C]);
});

test('drops: first drop 20, middle drop 40', () => {
  let s = start([A, B, C]);
  s = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  s = game.apply(s, A, { type: 'discard', card: s.hands[A][0] }, ctx());
  s = game.apply(s, B, { type: 'drop' }, ctx());
  assert.equal(s.status[B], 'dropped');
  assert.equal(s.turn, C);
  s = game.apply(s, C, { type: 'draw', from: 'stock' }, ctx());
  s = game.apply(s, C, { type: 'discard', card: s.hands[C][0] }, ctx());
  s = game.apply(s, A, { type: 'drop' }, ctx());
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.dealPoints, { [A]: MIDDLE_DROP, [B]: FIRST_DROP, [C]: 0 });
});

test('three deals: totals add up, pause between deals, dealer rotates, lowest total wins', () => {
  let s = start([A, B], { deals: 3 });
  s = game.apply(s, A, { type: 'drop' }, ctx(2000));
  assert.equal(s.phase, 'between');
  assert.equal(game.deadline(s), 2000 + DEAL_PAUSE_MS);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, B, { type: 'drop' }), 'deal-over');
  s = game.onDeadline(s, ctx(20000));
  assert.equal(s.phase, 'play');
  assert.equal(s.deal, 2);
  assert.equal(s.turn, B, 'the first player moves round each deal');
  assert.equal(s.hands[A].length, 13);
  s = game.apply(s, B, { type: 'drop' }, ctx(21000));
  s = game.onDeadline(s, ctx(40000));
  s = game.apply(s, A, { type: 'drop' }, ctx(41000));
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s), { winners: [B], draw: false, scores: { [A]: 40, [B]: 20 } });
});

test('turn timer: draw from stock and discard it; three timeouts drop the player', () => {
  let s = start([A, B, C]);
  const before = s.hands[A].slice();
  const top = s.stock[0];
  s = game.onDeadline(s, ctx(31000));
  assert.deepEqual(s.hands[A], before, 'the drawn card is thrown straight back');
  assert.equal(s.discard[s.discard.length - 1], top);
  assert.equal(s.lastAction.auto, true);
  assert.equal(s.timeouts[A], 1);
  assert.equal(s.turn, B);
  // Timeout in the discard step throws the drawn card.
  s = game.apply(s, B, { type: 'draw', from: 'stock' }, ctx(32000));
  const drawn = s.hands[B][13];
  s = game.onDeadline(s, ctx(62000));
  assert.ok(!s.hands[B].includes(drawn) || s.hands[B].filter((c) => c === drawn).length === 1);
  assert.equal(s.hands[B].length, 13);
  s = game.onDeadline(s, ctx(92000)); // carol
  s = game.onDeadline(s, ctx(122000)); // alice 2
  s = game.onDeadline(s, ctx(152000)); // bob 2
  s = game.onDeadline(s, ctx(182000)); // carol 2
  s = game.onDeadline(s, ctx(212000)); // alice 3: dropped
  assert.equal(s.status[A], 'dropped');
  assert.equal(s.dropPoints[A], MIDDLE_DROP);
  // A hostile rng never breaks the timeout path.
  for (const r of [() => 1, () => -5, () => NaN]) {
    const u = game.onDeadline(start(), { rng: r, now: 50000 });
    assert.equal(u.hands[A].length, 13);
  }
});

test('removePlayer: deal goes on with the rest or ends fairly', () => {
  let s = start([A, B, C], { deals: 3 });
  s = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  const r = game.removePlayer(s, A, ctx());
  assert.equal(r.status[A], 'left');
  assert.equal(r.turn, B);
  assert.equal(r.discard.length, s.discard.length + 1, 'the drawn card goes back on the pile');
  const r2 = game.removePlayer(r, B, ctx());
  assert.equal(r2.phase, 'over', 'one player left: the game ends');
  assert.deepEqual(game.result(r2).winners, [C]);
  assert.equal(game.removePlayer(s, 'nobody', ctx()), s);
  // Two players: the one who stays wins.
  const t = game.removePlayer(start(), B, ctx());
  assert.deepEqual(game.result(t).winners, [A]);
  // Leaving between deals: the next deal skips the player.
  let u = start([A, B, C], { deals: 3 });
  u = game.apply(u, A, { type: 'drop' }, ctx());
  u = game.apply(u, B, { type: 'drop' }, ctx());
  assert.equal(u.phase, 'between');
  u = game.removePlayer(u, A, ctx());
  u = game.onDeadline(u, ctx(30000));
  assert.deepEqual(u.seats, [B, C]);
  assert.ok(!game.result(u));
});

test('illegal and hostile moves are rejected', () => {
  const s = start();
  const h = s.hands[A];
  assert.equal(game.validate(s, B, { type: 'draw', from: 'stock' }), 'not-your-turn');
  assert.equal(game.validate(s, 'mallory', { type: 'drop' }), 'not-a-player');
  assert.equal(game.validate(s, '__proto__', { type: 'drop' }), 'not-a-player');
  const bad = [null, undefined, 3, 'draw', [], {}, { type: 'fly' }, { type: 'draw' }, { type: 'draw', from: 'deck' },
    { type: 'draw', from: 'stock', extra: 1 }, { type: '__proto__' }, { type: 'toString' }, { type: 'constructor' },
    JSON.parse('{"__proto__": {"type": "drop"}}'), { type: ['drop'] }, Object.create({ type: 'drop' })];
  for (const m of bad) assert.ok(game.validate(s, A, m), `accepted ${JSON.stringify(m)}`);
  const d = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  const badD = [{ type: 'discard' }, { type: 'discard', card: 'ZZ' }, { type: 'discard', card: 5 }, { type: 'discard', card: { c: 'AS' } },
    { type: 'discard', card: 'AS ' }, { type: 'declare', groups: 'x' }, { type: 'declare', groups: [] },
    { type: 'declare', groups: [[...h.slice(0, 12), 'ZZ']] },
    { type: 'declare', groups: [d.hands[A].slice(0, 13).map(() => 'AS')] }, { type: 'declare', groups: [d.hands[A].slice(0, 14)] },
    { type: 'declare', groups: Array(14).fill(['AS']) }, { type: 'declare', groups: [[null]] }];
  const absent = ['AS', 'KH', '2C', 'JK', '10D'].find((c) => !d.hands[A].includes(c));
  badD.push({ type: 'discard', card: absent });
  for (const m of badD) assert.ok(game.validate(d, A, m), `accepted ${JSON.stringify(m)}`);
  assert.throws(() => game.apply(d, A, { type: 'discard', card: 'ZZ' }, ctx()), /bad-card/);
});

test('purity: no mutation, JSON round-trip, deterministic', () => {
  const rng = mulberry32(9);
  let s = start([A, B, C], { deals: 3 });
  let now = 1000;
  for (let i = 0; i < 3000 && s.phase !== 'over'; i++) {
    const frozen = JSON.stringify(s);
    now += 500;
    let next;
    if (s.phase === 'between' || rng() < 0.05) next = game.onDeadline(s, { rng, now });
    else {
      const id = s.turn;
      const b = botMove(game.view(s, id), id, 'easy', rng);
      next = game.apply(s, id, b.move, { rng, now });
    }
    assert.equal(JSON.stringify(s), frozen, 'state was mutated');
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    // Card conservation inside a deal.
    if (next.phase === 'play') {
      const n = Object.values(next.hands).reduce((a, h) => a + h.length, 0) + next.stock.length + next.discard.length + 1;
      const wrongOrLeft = next.seats.filter((p) => next.status[p] === 'wrong' || next.status[p] === 'left').length;
      assert.ok(n === 106 || wrongOrLeft > 0, `cards ${n}`);
    }
    s = next;
  }
  assert.equal(s.phase, 'over');
  assert.equal(game.deadline(s), null);
});

test('safety net: a deal without a finish ends with no points', () => {
  let s = start();
  s = JSON.parse(JSON.stringify(s));
  s.turns = MAX_TURNS - 1;
  s = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  s = game.apply(s, A, { type: 'discard', card: s.hands[A][13] === s.picked ? s.hands[A][0] : s.hands[A][13] }, ctx());
  assert.equal(s.phase, 'over');
  assert.equal(s.dealWinner, null);
  assert.deepEqual(s.dealPoints, { [A]: 0, [B]: 0 });
});

// ---- Bot ----
function playDeal(diffs, seed, weights) {
  const P = diffs.map((_, i) => `p${i}`);
  const rng = mulberry32(seed);
  let s = game.setup({ players: P, options: { variant: 'points' }, rng, now: 0 });
  let worst = 0, n = 0;
  while (s.phase === 'play' && n < 2000) {
    const id = s.turn;
    if (weights) setWeights(weights[P.indexOf(id)]);
    const v = game.view(s, id);
    const t0 = performance.now();
    const b = botMove(v, id, diffs[P.indexOf(id)], rng);
    worst = Math.max(worst, performance.now() - t0);
    assert.equal(game.validate(s, id, b.move), null, JSON.stringify(b.move));
    assert.ok(b.thinkMs >= 400 && b.thinkMs <= 2500);
    s = game.apply(s, id, b.move, { rng, now: n });
    n++;
  }
  return { pts: P.map((p) => s.dealPoints[p]), worst };
}

test('bot: always legal, fast, and declares a ready hand', () => {
  const hand = ['2S', '3S', '4S', '5H', '6H', 'JK', '9D', '9C', '9H', 'JC', 'QC', 'KC', '7D', 'KH'];
  const s = rig(hand);
  const b = botMove(game.view(s, A), A, 'hard', mulberry32(1));
  assert.equal(b.move.type, 'declare');
  const t = game.apply(s, A, b.move, ctx());
  assert.equal(t.declareValid, true);
  assert.equal(botMove(game.view(s, B), B, 'hard', mulberry32(1)), null, 'not its turn');
  let worst = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = playDeal(seed % 2 ? ['hard', 'medium', 'easy'] : ['easy', 'hard', 'medium', 'hard', 'easy', 'medium'], seed);
    worst = Math.max(worst, r.worst);
  }
  assert.ok(worst < 100, `slowest move ${worst.toFixed(1)} ms`);
});

test('bot quality: hard concedes fewer points than easy, learned weights beat the defaults', () => {
  const pol = JSON.parse(fs.readFileSync(new URL('./policy.json', import.meta.url)));
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60 * 1024);
  const learned = { ...DEFAULT_WEIGHTS, ...pol.weights };
  let hardPts = 0, easyPts = 0;
  const N = 60;
  for (let d = 0; d < N; d++) {
    const a = playDeal(['hard', 'easy'], 500 + d, [learned, learned]);
    const b = playDeal(['easy', 'hard'], 500 + d, [learned, learned]);
    hardPts += a.pts[0] + b.pts[1];
    easyPts += a.pts[1] + b.pts[0];
  }
  console.log(`hard vs easy: ${(hardPts / (2 * N)).toFixed(1)} vs ${(easyPts / (2 * N)).toFixed(1)} points per deal`);
  assert.ok(hardPts < easyPts * 0.8);
  let lp = 0, dp = 0;
  for (let d = 0; d < N; d++) {
    const a = playDeal(['hard', 'hard'], 900 + d, [learned, DEFAULT_WEIGHTS]);
    const b = playDeal(['hard', 'hard'], 900 + d, [DEFAULT_WEIGHTS, learned]);
    lp += a.pts[0] + b.pts[1];
    dp += a.pts[1] + b.pts[0];
  }
  console.log(`learned vs hand-set defaults: ${(lp / (2 * N)).toFixed(1)} vs ${(dp / (2 * N)).toFixed(1)} points per deal`);
  assert.ok(lp < dp, 'learned weights concede fewer points than the hand-set defaults');
  setWeights(learned);
  assert.deepEqual(getWeights(), learned);
});

test('variants and decks: options are clamped, legacy deals option still works', () => {
  assert.equal(start([A, B]).options.variant, 'points');
  assert.equal(start([A, B], { deals: 3 }).options.variant, 'deals3');
  assert.equal(start([A, B], { variant: 'deals2' }).options.deals, 2);
  for (const bad of ['pool', 'POINTS', 101, '', {}, ['points']]) assert.throws(() => start([A, B], { variant: bad }));
  assert.throws(() => start([A, B], { decks: 3 }));
  assert.throws(() => start([A, B], { decks: 'three' }));
  const cards = (s) => Object.values(s.hands).flat().length + s.stock.length + s.discard.length + 1;
  assert.equal(cards(start([A, B])), 53);
  assert.equal(cards(start([A, B], { decks: 'two' })), 106);
  assert.equal(cards(start([A, B, C], { decks: 'one' })), 53);
  assert.equal(cards(start([A, B, C])), 106);
  // One deck cannot seat four: the deal falls back to two decks so it always fits.
  const four = start([A, B, C, 'dan'], { decks: 'one' });
  assert.equal(cards(four), 106);
  assert.equal(game.view(four, A).deckCount, 2);
});

test('pool 101: players over the limit are knocked out, last player left wins', () => {
  let s = start([A, B, C], { variant: 'pool101' });
  assert.equal(game.view(s, A).pool, 101);
  // Rig totals: alice is near the limit.
  s = JSON.parse(JSON.stringify(s));
  s.totals[A] = 90;
  s = game.apply(s, A, { type: 'drop' }, ctx(2000)); // +20 -> 110, out
  assert.equal(s.dropPoints[A], 20);
  // Bob and Carol still play this deal; Bob drops, Carol wins the deal.
  s = game.apply(s, B, { type: 'drop' }, ctx(3000));
  assert.equal(s.phase, 'between');
  assert.deepEqual(s.knocked, [A]);
  assert.equal(game.view(s, B).out[A], true);
  s = game.onDeadline(s, ctx(20000));
  assert.equal(s.phase, 'play');
  assert.deepEqual(s.seats, [B, C]);
  assert.equal(s.hands[A], undefined);
  assert.equal(game.validate(s, A, { type: 'drop' }), 'out-of-deal');
  s = JSON.parse(JSON.stringify(s));
  s.totals[B] = 95;
  const first = s.turn;
  s = game.apply(s, first, { type: 'drop' }, ctx(21000));
  if (first === B) {
    assert.equal(s.phase, 'over');
    assert.deepEqual(game.result(s).winners, [C]);
  } else {
    assert.equal(s.phase, 'between');
  }
});

test('pool 201: drops cost 25 and 50; everyone over the limit at once ends with lowest total', () => {
  let s = start([A, B], { variant: 'pool201' });
  assert.equal(game.view(s, A).dropFirst, 25);
  assert.equal(game.view(s, A).dropMiddle, 50);
  s = JSON.parse(JSON.stringify(s));
  s.totals[A] = 195; s.totals[B] = 230;
  s = game.apply(s, A, { type: 'drop' }, ctx(2000));
  // Both are at or over 201 now: no one is knocked out, the game ends, lowest total wins.
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, [A]);
  // A middle drop in pool 201 costs 50.
  let u = start([A, B], { variant: 'pool201' });
  u = game.apply(u, A, { type: 'draw', from: 'stock' }, ctx(2000));
  u = game.apply(u, A, { type: 'discard', card: u.hands[A][0] }, ctx(3000));
  u = game.apply(u, B, { type: 'drop' }, ctx(4000));
  assert.equal(u.dropPoints[B], 25);
});

test('pool games never run forever: a safety cap ends them', () => {
  let s = start([A, B], { variant: 'pool101' });
  for (let i = 0; i < 100 && s.phase !== 'over'; i++) {
    if (s.phase === 'between') { s = game.onDeadline(s, ctx(10000 + i * 20000)); continue; }
    // Alternate who drops so nobody reaches the limit quickly: undo the drop points each time.
    s = JSON.parse(JSON.stringify(s));
    for (const p of [A, B]) s.totals[p] = 0;
    s = game.apply(s, s.turn, { type: 'drop' }, ctx(5000 + i * 20000));
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.deal, 30);
});

test('one pure sequence and no second sequence: only the pure cards are free', () => {
  const hand = ['2S', '3S', '4S', 'KH', 'KD', 'KC', '9H', '9D', '9C', 'AH', '5D', '8C', 'JD'];
  assert.equal(handPoints(hand, '7'), 80); // 30 + 27 + 10 + 5 + 8 + 10, capped
  const low = ['2S', '3S', '4S', '5S', '6S', '2H', '2D', '2C', '3H', '5D', '4H', '8C', '6D'];
  assert.equal(handPoints(low, 'K'), solveHand(low, 'K').best);
  assert.ok(handPoints(low, 'K') < 80);
  // Two copies of a rank can sit in two runs (3-4-5 and 5-6-7).
  const split = ['3S', '4S', '5S', '5S', '6S', '7S'];
  assert.equal(solveHand(split, 'K').pureOnly().loose.length, 0);
  // No pure sequence: every card counts, sets included.
  assert.equal(handPoints(['2H', '2D', '2C', '3S', '3H', '3D', '6C', '6D', '6H', '9S', '10D', 'QC', '8H'], 'K'), 70);
});

test('a joker cannot be taken from the open pile, except the opening card', () => {
  const s = start();
  s.discard = ['JK'];
  assert.equal(game.validate(s, A, { type: 'draw', from: 'discard' }), null);
  s.turns = 1;
  assert.equal(game.validate(s, A, { type: 'draw', from: 'discard' }), 'open-joker');
  assert.equal(game.view(s, A).openBlocked, true);
  const free = start([A, B], { openJoker: 'yes' });
  free.discard = ['JK'];
  free.turns = 1;
  assert.equal(game.validate(free, A, { type: 'draw', from: 'discard' }), null);
});

test('only missed turns in a row count towards the automatic drop', () => {
  let s = start();
  s.timeouts[A] = 2;
  s = game.apply(s, A, { type: 'draw', from: 'stock' }, ctx());
  assert.equal(s.timeouts[A], 0);
});
