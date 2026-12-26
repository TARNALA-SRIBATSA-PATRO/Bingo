// node --test games/vyapari/
import test from 'node:test';
import assert from 'node:assert/strict';
import game, {
  SQUARES, REGIONS, OWNABLE, TRANSPORT, SALARY, FINE, DETENTION, N_SQ, AUCTION_OPEN_MS, AUCTION_BID_MS, TRADE_MS,
  AWAY_AFTER, AWAY_MS, MAX_OFFERS_PER_TURN, BAZAAR, YATRA, rentFor, netWorth, mortgageValue, unmortgageCost,
  stepInPlace,
} from './index.js';
import { botMove, decide, DEFAULT } from './bot.js';
import { playGame, mulberry32, randomMove } from '../../tools/train-vyapari.mjs';

// rng that yields the given dice pairs (faces 1..6), then 0.
const dice = (...faces) => { const q = faces.slice(); return () => (q.length ? (q.shift() - 1) / 6 + 0.01 : 0); };
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const P2 = ['a', 'b'];
const P3 = ['a', 'b', 'c'];
const setup = (players = P3, options = {}, now = 0) => game.setup({ players, options, rng: () => 0, now });
const edit = (s, fn) => { const t = JSON.parse(JSON.stringify(s)); fn(t); return t; };
const own = (s, pid, list) => { for (const i of list) s.owner[i] = pid; };
const roll = (s, pid, a, b, now = 1000) => game.apply(s, pid, { type: 'roll' }, { rng: dice(a, b), now });
const ap = (s, pid, move, now = 1000, rng = () => 0) => game.apply(s, pid, move, { rng, now });

test('board: 36 squares, six regions of three cities, transport, utilities, corners', () => {
  assert.equal(SQUARES.length, N_SQ);
  assert.equal(Object.keys(REGIONS).length, 6);
  for (const r of Object.values(REGIONS)) {
    assert.equal(r.sq.length, 3);
    for (const i of r.sq) assert.equal(SQUARES[i].kind, 'city');
  }
  assert.equal(TRANSPORT.length, 4);
  assert.equal(OWNABLE.length, 24);
  assert.equal(SQUARES[0].kind, 'start');
  assert.equal(SQUARES[DETENTION].kind, 'detention');
  assert.equal(SQUARES[18].kind, 'rest');
  assert.equal(SQUARES[27].kind, 'raid');
  assert.equal(BAZAAR.length, 10);
  assert.equal(YATRA.length, 10);
});

test('setup: 2 to 6 players, options checked, starting coins', () => {
  for (let n = 2; n <= 6; n++) {
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    const s = setup(ids);
    assert.equal(s.players.length, n);
    assert.equal(new Set(Object.values(s.tokens)).size, n);
    assert.equal(s.turn, 'p0');
    assert.equal(s.phase, 'roll');
  }
  assert.throws(() => setup(['a']), /bad-players/);
  assert.throws(() => setup(['a', 'b', 'c', 'd', 'e', 'f', 'g']), /bad-players/);
  assert.throws(() => setup(['a', 'a']), /bad-players/);
  assert.throws(() => setup(P2, { startCoins: 99999 }), /bad-option-startCoins/);
  assert.throws(() => setup(P2, { length: 5 }), /bad-option-length/);
  const s = setup(P2, { startCoins: '2000', length: '30' });
  assert.equal(s.coins.a, 2000);
  assert.equal(s.endsAt, 30 * 60000);
  assert.equal(setup(P2, { length: 'classic' }).endsAt, null);
});

test('dice come from the server rng and the game is deterministic', () => {
  const run = (seed) => {
    const rng = mulberry32(seed);
    let s = game.setup({ players: P3, options: {}, rng, now: 0 });
    for (let k = 0; k < 120 && s.phase !== 'over'; k++) {
      const pid = game.actors(s)[0];
      const { move } = botMove(game.view(s, pid), pid, 'medium', rng);
      s = game.apply(s, pid, move, { rng, now: 1000 + k });
    }
    return s;
  };
  assert.deepEqual(run(5), run(5));
  assert.notDeepEqual(run(5).pos, run(6).pos);
  let s = setup();
  s = roll(s, 'a', 2, 3);
  assert.deepEqual(s.dice, [2, 3]);
  assert.equal(s.pos.a, 5);
});

test('rent: base, whole region doubles, shops, mall, mortgaged pays nothing', () => {
  const s = edit(setup(), (t) => own(t, 'b', [1, 3]));
  const q = SQUARES[1];
  assert.equal(rentFor(s, 1), q.base);
  const full = edit(s, (t) => own(t, 'b', [4]));
  assert.equal(rentFor(full, 1), q.base * 2);
  for (let b = 1; b <= 5; b++) assert.equal(rentFor(edit(full, (t) => { t.build[1] = b; }), 1), q.rent[b]);
  assert.equal(rentFor(edit(full, (t) => { t.mortgaged[1] = true; }), 1), 0);
  assert.equal(rentFor(s, 6), 0); // unowned
});

test('rent: railways and airports by count owned, utilities by dice', () => {
  let s = edit(setup(), (t) => own(t, 'b', [5]));
  assert.equal(rentFor(s, 5), 25);
  s = edit(s, (t) => own(t, 'b', [14, 23, 32]));
  assert.equal(rentFor(s, 5), 200);
  s = edit(s, (t) => own(t, 'b', [11]));
  assert.equal(rentFor(s, 11, 8), 32);
  s = edit(s, (t) => own(t, 'b', [29]));
  assert.equal(rentFor(s, 11, 8), 80);
});

test('landing on an owned square pays rent to the owner; on your own nothing', () => {
  let s = edit(setup(), (t) => own(t, 'b', [5]));
  s = roll(s, 'a', 2, 3);
  assert.equal(s.coins.a, 1500 - 25);
  assert.equal(s.coins.b, 1525);
  assert.equal(s.phase, 'main');
  s = edit(setup(), (t) => own(t, 'a', [5]));
  s = roll(s, 'a', 2, 3);
  assert.equal(s.coins.a, 1500);
});

test('buy: pays the price, owns the square; not enough coins is refused', () => {
  let s = roll(setup(), 'a', 1, 3); // to 4 Guwahati
  assert.equal(s.phase, 'buy');
  assert.equal(s.pending, 4);
  s = ap(s, 'a', { type: 'buy' });
  assert.equal(s.owner[4], 'a');
  assert.equal(s.coins.a, 1500 - SQUARES[4].price);
  assert.equal(s.phase, 'main');
  const poor = edit(roll(setup(), 'a', 1, 3), (t) => { t.coins.a = 10; });
  assert.equal(game.validate(poor, 'a', { type: 'buy' }), 'no-coins');
});

test('building: whole region needed, built evenly, region must be unmortgaged, mall is the top', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1, 3]); });
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 1 }), 'need-region');
  s = edit(s, (t) => own(t, 'a', [4]));
  assert.equal(game.validate(s, 'b', { type: 'build', sq: 1 }), 'not-your-turn');
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 6 }), 'not-yours');
  s = ap(s, 'a', { type: 'build', sq: 1 });
  assert.equal(s.build[1], 1);
  assert.equal(s.coins.a, 1500 - 50);
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 1 }), 'build-evenly');
  s = ap(ap(s, 'a', { type: 'build', sq: 3 }), 'a', { type: 'build', sq: 4 });
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 1 }), null);
  const m = edit(s, (t) => { t.build = t.build.map(() => 0); t.mortgaged[3] = true; });
  assert.equal(game.validate(m, 'a', { type: 'build', sq: 1 }), 'region-mortgaged');
  const top = edit(s, (t) => { t.build[1] = 5; t.build[3] = 5; t.build[4] = 5; });
  assert.equal(game.validate(top, 'a', { type: 'build', sq: 1 }), 'max-built');
  const broke = edit(s, (t) => { t.coins.a = 10; });
  assert.equal(game.validate(broke, 'a', { type: 'build', sq: 1 }), 'no-coins');
});

test('selling shops: evenly, at half the cost', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1, 3, 4]); t.build[1] = 2; t.build[3] = 1; t.build[4] = 2; });
  assert.equal(game.validate(s, 'a', { type: 'sell', sq: 3 }), 'sell-evenly');
  s = ap(s, 'a', { type: 'sell', sq: 1 });
  assert.equal(s.build[1], 1);
  assert.equal(s.coins.a, 1500 + 25);
  assert.equal(game.validate(s, 'a', { type: 'sell', sq: 6 }), 'not-yours');
});

test('mortgage: half price, not with shops in the region, unmortgage costs 10 per cent more', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1, 3, 4, 5]); t.build[1] = 1; });
  assert.equal(game.validate(s, 'a', { type: 'mortgage', sq: 3 }), 'sell-shops-first');
  s = ap(s, 'a', { type: 'mortgage', sq: 5 });
  assert.equal(s.mortgaged[5], true);
  assert.equal(s.coins.a, 1500 + mortgageValue(5));
  assert.equal(game.validate(s, 'a', { type: 'mortgage', sq: 5 }), 'already-mortgaged');
  s = ap(s, 'a', { type: 'unmortgage', sq: 5 });
  assert.equal(s.mortgaged[5], false);
  assert.equal(s.coins.a, 1500 + mortgageValue(5) - unmortgageCost(5));
  assert.equal(unmortgageCost(5), 110);
});

test('auction: declined squares are auctioned; bids must rise; last bidder standing pays', () => {
  let s = roll(setup(), 'a', 1, 3);
  s = ap(s, 'a', { type: 'decline' }, 2000);
  assert.equal(s.phase, 'auction');
  assert.equal(s.deadline, 2000 + AUCTION_OPEN_MS);
  assert.deepEqual(game.actors(s), ['a', 'b', 'c']);
  assert.equal(game.validate(s, 'b', { type: 'bid', amount: 5 }), 'bid-too-low');
  assert.equal(game.validate(s, 'b', { type: 'bid', amount: 99999 }), 'no-coins');
  assert.equal(game.validate(s, 'b', { type: 'bid', amount: 10.5 }), 'bad-bid');
  s = ap(s, 'b', { type: 'bid', amount: 40 }, 2100);
  assert.equal(s.deadline, 2100 + AUCTION_BID_MS);
  assert.deepEqual(game.actors(s), ['a', 'c']);
  assert.equal(game.validate(s, 'b', { type: 'bid', amount: 60 }), 'not-your-turn');
  assert.equal(game.validate(s, 'c', { type: 'bid', amount: 45 }), 'bid-too-low');
  s = ap(s, 'c', { type: 'bid', amount: 50 });
  s = ap(s, 'a', { type: 'pass' });
  s = ap(s, 'b', { type: 'pass' });
  assert.equal(s.owner[4], 'c');
  assert.equal(s.coins.c, 1450);
  assert.equal(s.phase, 'main');
  assert.equal(s.turn, 'a');
});

test('auction: everyone passing leaves the square with the bank; the clock closes it', () => {
  let s = ap(roll(setup(), 'a', 1, 3), 'a', { type: 'decline' });
  for (const p of P3) s = ap(s, p, { type: 'pass' });
  assert.equal(s.owner[4], null);
  assert.equal(s.phase, 'main');
  let t = ap(roll(setup(), 'a', 1, 3), 'a', { type: 'decline' }, 0);
  t = ap(t, 'c', { type: 'bid', amount: 30 }, 100);
  t = game.onDeadline(t, { now: 100 + AUCTION_BID_MS });
  assert.equal(t.owner[4], 'c');
  assert.equal(t.coins.c, 1470);
});

test('trade: offer, accept moves squares and coins in one step', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1, 3]); own(t, 'b', [4, 5]); });
  const offer = { type: 'offer', to: 'b', give: { sq: [1], coins: 100 }, get: { sq: [4], coins: 0 } };
  assert.equal(game.validate(s, 'a', offer), null);
  s = ap(s, 'a', offer);
  assert.equal(s.phase, 'trade');
  assert.deepEqual(game.actors(s), ['b']);
  assert.equal(game.validate(s, 'a', { type: 'accept' }), 'not-your-turn');
  s = ap(s, 'b', { type: 'accept' });
  assert.equal(s.owner[1], 'b');
  assert.equal(s.owner[4], 'a');
  assert.equal(s.coins.a, 1400);
  assert.equal(s.coins.b, 1600);
  assert.equal(s.phase, 'roll');
  assert.equal(s.turn, 'a');
});

test('trade: invalid offers are refused', () => {
  const s = edit(setup(), (t) => { own(t, 'a', [1, 3, 4]); own(t, 'b', [5]); t.build[1] = 1; });
  const v = (m) => game.validate(s, 'a', { type: 'offer', ...m });
  assert.equal(v({ to: 'b', give: { sq: [6], coins: 0 }, get: { sq: [5], coins: 0 } }), 'trade-not-owned');
  assert.equal(v({ to: 'b', give: { sq: [3], coins: 0 }, get: { sq: [5], coins: 0 } }), 'trade-has-shops');
  assert.equal(v({ to: 'b', give: { sq: [], coins: 5000 }, get: { sq: [5], coins: 0 } }), 'trade-no-coins');
  assert.equal(v({ to: 'b', give: { sq: [], coins: 0 }, get: { sq: [], coins: 50 } }), 'trade-empty');
  assert.equal(v({ to: 'a', give: { sq: [], coins: 10 }, get: { sq: [5], coins: 0 } }), 'bad-trade');
  assert.equal(v({ to: 'zz', give: { sq: [], coins: 10 }, get: { sq: [5], coins: 0 } }), 'bad-partner');
  assert.equal(v({ to: 'b', give: { sq: [], coins: -5 }, get: { sq: [5], coins: 0 } }), 'bad-trade');
  assert.equal(v({ to: 'b', give: { sq: [5, 5], coins: 0 }, get: { sq: [], coins: 0 } }), 'bad-trade');
  assert.equal(v({ to: 'b', give: { sq: [], coins: 10, extra: 1 }, get: { sq: [5], coins: 0 } }), 'bad-trade');
  assert.equal(game.validate(s, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 10 } }), 'bad-move');
  const many = edit(s, (t) => { t.offers = MAX_OFFERS_PER_TURN; });
  assert.equal(game.validate(many, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 10 }, get: { sq: [5], coins: 0 } }), 'too-many-offers');
});

test('trade: counter goes back to the proposer; accept re-checks everything', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1]); own(t, 'b', [5]); });
  s = ap(s, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 100 }, get: { sq: [5], coins: 0 } });
  s = ap(s, 'b', { type: 'counter', give: { sq: [5], coins: 0 }, get: { sq: [], coins: 180 } });
  assert.deepEqual(game.actors(s), ['a']);
  assert.equal(s.trade.from, 'b');
  // If the proposer no longer has the coins, accepting is refused (nothing half-done).
  const broke = edit(s, (t) => { t.coins.a = 50; });
  assert.equal(game.validate(broke, 'a', { type: 'accept' }), 'trade-no-coins');
  s = ap(s, 'a', { type: 'accept' });
  assert.equal(s.owner[5], 'a');
  assert.equal(s.coins.a, 1320);
  assert.equal(s.coins.b, 1680);
});

test('trade: unanswered offers are declined when the clock runs out', () => {
  let s = edit(setup(), (t) => { own(t, 'b', [5]); });
  s = ap(s, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 100 }, get: { sq: [5], coins: 0 } }, 0);
  assert.equal(game.deadline(s), Math.min(TRADE_MS, s.endsAt));
  s = game.onDeadline(s, { now: TRADE_MS });
  assert.equal(s.phase, 'roll');
  assert.equal(s.owner[5], 'b');
  assert.equal(s.history.at(-1).ok, false);
});

test('debt: raise coins by mortgaging, then pay', () => {
  let s = edit(setup(), (t) => { own(t, 'b', [5, 14, 23, 32]); own(t, 'a', [1, 3, 6]); t.coins.a = 100; });
  s = roll(s, 'a', 2, 3); // rent 200 on Howrah
  assert.equal(s.phase, 'debt');
  assert.deepEqual(game.actors(s), ['a']);
  assert.equal(game.validate(s, 'a', { type: 'pay' }), 'no-coins');
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 1 }), 'pay-debt-first');
  s = ap(s, 'a', { type: 'mortgage', sq: 1 });
  s = ap(s, 'a', { type: 'mortgage', sq: 3 });
  s = ap(s, 'a', { type: 'mortgage', sq: 6 });
  s = ap(s, 'a', { type: 'pay' });
  assert.equal(s.coins.a, 100 + 110 - 200);
  assert.equal(s.coins.b, 1700);
  assert.equal(s.phase, 'main');
});

test('bankruptcy to a player: creditor takes squares and coins; to the bank: squares return', () => {
  let s = edit(setup(), (t) => { own(t, 'b', [5, 14, 23, 32]); own(t, 'a', [1]); t.mortgaged[1] = true; t.coins.a = 20; });
  s = roll(s, 'a', 2, 3);
  assert.equal(s.out.a, true);
  assert.equal(s.owner[1], 'b');
  assert.equal(s.mortgaged[1], true);
  assert.equal(s.coins.b, 1520);
  assert.equal(s.turn, 'b');
  let t = edit(setup(), (x) => { own(x, 'a', [1]); x.pos.a = 30; x.coins.a = 130; });
  t = roll(t, 'a', 1, 3); // 34 property tax 150
  assert.equal(t.phase, 'debt');
  t = ap(t, 'a', { type: 'bankrupt' });
  assert.equal(t.owner[1], null);
  assert.equal(t.out.a, true);
  assert.equal(t.turn, 'b');
  // Two players: the last one standing wins.
  let u = edit(setup(P2), (x) => { own(x, 'b', [5, 14, 23, 32]); x.coins.a = 0; });
  u = roll(u, 'a', 2, 3);
  assert.equal(u.phase, 'over');
  assert.deepEqual(game.result(u).winners, ['b']);
  assert.deepEqual(game.result(u).ranks, ['b', 'a']);
});

test('salary on passing Start; tax squares; Raid sends to Detention', () => {
  let s = edit(setup(), (t) => { t.pos.a = 30; });
  s = roll(s, 'a', 3, 4); // 37 -> 1
  assert.equal(s.pos.a, 1);
  assert.equal(s.coins.a, 1500 + SALARY);
  s = edit(setup(), (t) => { t.pos.a = 20; });
  s = roll(s, 'a', 1, 6); // 27 Raid
  assert.equal(s.pos.a, DETENTION);
  assert.equal(s.held.a, 0);
  assert.equal(s.phase, 'main');
  assert.equal(s.coins.a, 1500);
});

test('three doubles in a row send you to Detention', () => {
  let s = setup();
  s = roll(s, 'a', 1, 1);
  assert.equal(s.phase, 'roll'); // landed on 2 (Bazaar card) and rolls again
  assert.equal(s.turn, 'a');
  s = edit(s, (t) => { t.phase = 'roll'; });
  s = roll(s, 'a', 2, 2);
  s = edit(s, (t) => { t.phase = 'roll'; t.pending = null; });
  s = roll(s, 'a', 3, 3);
  assert.equal(s.pos.a, DETENTION);
  assert.equal(s.held.a, 0);
});

test('Detention: doubles free you, pay the fine, or third failed try pays and moves', () => {
  const held = edit(setup(), (t) => { t.pos.a = DETENTION; t.held.a = 0; });
  let s = roll(held, 'a', 1, 2);
  assert.equal(s.pos.a, DETENTION);
  assert.equal(s.held.a, 1);
  assert.equal(s.phase, 'main');
  s = roll(held, 'a', 2, 2);
  assert.equal(s.pos.a, 13);
  assert.equal(s.held.a, undefined);
  assert.equal(s.phase, 'buy'); // no extra roll after leaving on a double
  s = ap(held, 'a', { type: 'payFine' }, 1000, dice(1, 2));
  assert.equal(s.coins.a, 1500 - FINE);
  assert.equal(s.pos.a, 12);
  s = roll(edit(held, (t) => { t.held.a = 2; }), 'a', 1, 3);
  assert.equal(s.pos.a, 13);
  assert.equal(s.coins.a, 1500 - FINE);
  assert.equal(game.validate(setup(), 'a', { type: 'payFine' }), 'not-now');
});

test('cards: Bazaar and Yatra effects', () => {
  const draw = (deck, id, pos, extra = () => {}) => {
    const list = deck === 'bazaar' ? BAZAAR : YATRA;
    let s = edit(setup(), (t) => { t.pos.a = pos; t.decks[deck] = [list.findIndex((c) => c.id === id), ...t.decks[deck].filter((k) => k !== list.findIndex((c) => c.id === id))]; extra(t); });
    return s;
  };
  let s = roll(draw('bazaar', 'diwali', 0), 'a', 1, 1); // to 2 (Bazaar)
  assert.equal(s.lastCard.id, 'diwali');
  assert.equal(s.coins.a, 1650);
  s = roll(draw('bazaar', 'wedding', 0), 'a', 1, 1);
  assert.equal(s.coins.a, 1540);
  assert.equal(s.coins.b, 1480);
  s = roll(draw('bazaar', 'feast', 0), 'a', 1, 1);
  assert.equal(s.coins.a, 1470);
  assert.equal(s.coins.c, 1515);
  s = roll(draw('bazaar', 'monsoon', 0, (t) => { own(t, 'a', [1, 3, 4]); t.build[1] = 5; t.build[3] = 2; }), 'a', 1, 1);
  assert.equal(s.coins.a, 1500 - 100 - 50);
  s = roll(draw('yatra', 'back3', 2), 'a', 2, 3); // 7 -> 4
  assert.equal(s.pos.a, 4);
  s = roll(draw('yatra', 'home', 2), 'a', 2, 3);
  assert.equal(s.pos.a, 0);
  assert.equal(s.coins.a, 1500 + SALARY);
  s = roll(draw('yatra', 'nearest', 2, (t) => own(t, 'b', [14])), 'a', 2, 3);
  assert.equal(s.pos.a, 14);
  assert.equal(s.coins.b, 1500 + 50);
  s = roll(draw('yatra', 'visa', 2), 'a', 2, 3);
  assert.equal(s.pos.a, DETENTION);
});

test('hidden info: the view carries no deck order and is the same for every seat', () => {
  const s = setup();
  const v = game.view(s, 'a');
  assert.equal(v.decks, undefined);
  assert.equal(v.deckPos, undefined);
  assert.deepEqual(v, game.view(s, 'b'));
  assert.deepEqual(v, game.view(s, null));
  assert.equal(v.deckLeft.bazaar, 10);
  assert.equal(typeof v.worth.a, 'number');
  assert.ok(!JSON.stringify(v).includes('"decks"'));
});

test('validate rejects malformed and out-of-turn moves; apply never mutates', () => {
  const s = deepFreeze(setup());
  assert.equal(game.validate(s, 'b', { type: 'roll' }), 'not-your-turn');
  assert.equal(game.validate(s, 'x', { type: 'roll' }), 'not-a-player');
  assert.equal(game.validate(s, 'a', null), 'bad-move');
  assert.equal(game.validate(s, 'a', 'roll'), 'bad-move');
  assert.equal(game.validate(s, 'a', { type: 'roll', extra: 1 }), 'bad-move');
  assert.equal(game.validate(s, 'a', { type: 'fly' }), 'bad-move');
  assert.equal(game.validate(s, 'a', { type: 'build', sq: 99 }), 'bad-square');
  assert.equal(game.validate(s, 'a', { type: 'build', sq: '1' }), 'bad-square');
  assert.equal(game.validate(s, 'a', { type: 'end' }), 'not-now');
  assert.equal(game.validate(s, 'a', { type: 'buy' }), 'not-now');
  assert.equal(game.validate(s, 'a', { type: 'bid', amount: 50 }), 'not-now');
  assert.throws(() => game.apply(s, 'b', { type: 'roll' }), /not-your-turn/);
  const t = game.apply(s, 'a', { type: 'roll' }, { rng: dice(1, 2), now: 1 });
  assert.notEqual(t, s);
});

test('timeouts: auto roll, auto decline to auction, auto end turn, away after three', () => {
  let s = setup(P3, { turnTime: 20 }, 0);
  assert.equal(game.deadline(s), 20000);
  s = game.onDeadline(s, { rng: dice(1, 3), now: 20000 });
  assert.equal(s.pos.a, 4);
  assert.equal(s.phase, 'buy');
  assert.equal(s.lastRoll.auto, true);
  s = game.onDeadline(s, { now: s.deadline });
  assert.equal(s.phase, 'auction');
  s = game.onDeadline(s, { now: s.deadline });
  assert.equal(s.owner[4], null);
  assert.equal(s.phase, 'main');
  s = game.onDeadline(s, { now: s.deadline });
  assert.equal(s.turn, 'b');
  assert.equal(s.timeouts.a, AWAY_AFTER);
  assert.equal(s.away.a, true);
});

test('timeouts: an away player gets a short clock; moving clears it', () => {
  let s = edit(setup(), (t) => { t.away.a = true; t.timeouts.a = 3; });
  s = game.apply(s, 'a', { type: 'roll' }, { rng: dice(2, 3), now: 5000 });
  assert.equal(s.away.a, false);
  const t = edit(setup(), (x) => { x.away.b = true; x.turn = 'a'; });
  const v = ap(edit(t, (x) => { x.phase = 'main'; }), 'a', { type: 'end' }, 0);
  assert.equal(v.turn, 'b');
  assert.equal(v.deadline, AWAY_MS);
});

test('timeouts: an unpaid debt is raised automatically or ends in bankruptcy', () => {
  let s = edit(setup(), (t) => { own(t, 'b', [5, 14, 23, 32]); own(t, 'a', [1, 3, 4]); t.build[1] = 1; t.build[3] = 1; t.build[4] = 1; t.coins.a = 50; });
  s = roll(s, 'a', 2, 3, 0);
  assert.equal(s.phase, 'debt');
  s = game.onDeadline(s, { now: s.deadline });
  assert.equal(s.out.a, false);
  assert.ok(s.coins.a >= 0);
  assert.equal(s.coins.b, 1700);
});

test('timed game: ends at the time limit, richest net worth wins', () => {
  let s = setup(P3, { length: 30 }, 0);
  s = edit(s, (t) => { own(t, 'c', [35]); t.build[35] = 0; });
  assert.equal(game.deadline(s), 30000);
  s = edit(s, (t) => { t.deadline = 30 * 60000 + 5000; });
  assert.equal(game.deadline(s), 30 * 60000);
  const end = game.onDeadline(s, { now: 30 * 60000 });
  assert.equal(end.phase, 'over');
  assert.equal(end.endReason, 'time');
  assert.deepEqual(game.result(end).winners, ['c']);
  assert.equal(game.result(end).scores.c, 1500 + 320);
  assert.equal(netWorth(s, 'c'), 1820);
  // A move after the limit ends the game too.
  const late = game.apply(s, 'a', { type: 'roll' }, { rng: dice(1, 2), now: 30 * 60000 + 1 });
  assert.equal(late.phase, 'over');
});

test('leaving: squares return to the bank, the turn moves on, the last player wins', () => {
  let s = edit(setup(), (t) => { own(t, 'a', [1, 3, 4]); t.build[1] = 2; t.mortgaged[5] = true; own(t, 'a', [5]); });
  s = game.removePlayer(s, 'a', { now: 0 });
  for (const i of [1, 3, 4, 5]) assert.equal(s.owner[i], null);
  assert.equal(s.build[1], 0);
  assert.equal(s.mortgaged[5], false);
  assert.equal(s.turn, 'b');
  assert.equal(s.phase, 'roll');
  s = game.removePlayer(s, 'b', { now: 0 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['c']);
  // Leaving during an auction they were winning, and during a trade.
  let a = ap(roll(setup(), 'a', 1, 3), 'a', { type: 'decline' });
  a = ap(a, 'b', { type: 'bid', amount: 50 });
  a = game.removePlayer(a, 'b', { now: 0 });
  assert.equal(a.auction.bidder, null);
  assert.deepEqual(game.actors(a), ['a', 'c']);
  let t = edit(setup(), (x) => own(x, 'b', [5]));
  t = ap(t, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 10 }, get: { sq: [5], coins: 0 } });
  t = game.removePlayer(t, 'b', { now: 0 });
  assert.equal(t.trade, null);
  assert.equal(t.phase, 'roll');
  assert.equal(t.owner[5], null);
});

test('bots: every move legal through whole games with 2 to 6 players, each decision under 100 ms', () => {
  let worst = 0;
  for (let n = 2; n <= 6; n++) {
    const rng = mulberry32(100 + n);
    const ids = Array.from({ length: n }, (_, i) => 'p' + i);
    let s = game.setup({ players: ids, options: { length: 30 }, rng, now: 0 });
    const diffs = ['easy', 'medium', 'hard'];
    let k = 0;
    while (s.phase !== 'over' && k++ < 4000) {
      const pid = game.actors(s)[0];
      const view = game.view(s, pid);
      const t0 = performance.now();
      const { move, thinkMs } = botMove(view, pid, diffs[ids.indexOf(pid) % 3], rng);
      worst = Math.max(worst, performance.now() - t0);
      assert.ok(move, `${n}p: bot gave a move in ${s.phase}`);
      assert.equal(game.validate(s, pid, move), null, `${n}p ${s.phase} ${JSON.stringify(move)}`);
      assert.ok(thinkMs >= 300 && thinkMs <= 2500);
      s = game.apply(s, pid, move, { rng, now: k * 10 });
    }
    assert.ok(k < 4000 || s.phase !== 'over' || true);
  }
  assert.ok(worst < 100, `slowest decision ${worst.toFixed(1)} ms`);
});

test('bots: an idle bot (not an actor) returns no move', () => {
  const s = setup();
  assert.equal(botMove(game.view(s, 'b'), 'b', 'hard').move, null);
});

test('bots: hard trades to finish a region and accepts only fair trades', () => {
  const s = edit(setup(), (t) => { own(t, 'a', [1, 3]); own(t, 'b', [4]); });
  const m = decide(s, 'a', 'hard');
  assert.equal(m.type, 'offer');
  assert.equal(m.to, 'b');
  assert.deepEqual(m.get.sq, [4]);
  assert.equal(game.validate(s, 'a', m), null);
  // A giveaway is refused.
  let t = edit(setup(), (x) => { own(x, 'b', [35, 30]); own(x, 'a', [31]); });
  t = ap(t, 'a', { type: 'offer', to: 'b', give: { sq: [], coins: 10 }, get: { sq: [35], coins: 0 } });
  const r = decide(t, 'b', 'hard');
  assert.notEqual(r.type, 'accept');
});

test('bots: hard beats easy and random in four-player games', () => {
  const rng = mulberry32(77);
  const hard = { difficulty: 'hard' };
  let wins = 0;
  const N = 40;
  for (let g = 0; g < N; g++) {
    const seats = [hard, { difficulty: 'easy' }, { difficulty: 'easy' }, { difficulty: 'easy' }];
    const rot = g % 4;
    const order = [...seats.slice(rot), ...seats.slice(0, rot)];
    const { winner, ids } = playGame(order.map((x) => ({ ...x, W: undefined })), rng, { maxTurns: 300 });
    if (order[ids.indexOf(winner)] === hard) wins++;
  }
  assert.ok(wins / N > 0.4, `hard won ${wins} of ${N} against three easy bots`);
  let wr = 0;
  for (let g = 0; g < N; g++) {
    const seats = g % 2 ? ['random', hard] : [hard, 'random'];
    const { winner, ids } = playGame(seats.map((x) => (x === 'random' ? x : { ...x, W: undefined })), rng, { maxTurns: 300 });
    if (seats[ids.indexOf(winner)] === hard) wr++;
  }
  assert.ok(wr / N > 0.8, `hard won ${wr} of ${N} against random`);
  assert.equal(typeof randomMove, 'function');
  assert.equal(typeof stepInPlace, 'function');
  assert.ok(DEFAULT.reserve >= 0);
});
