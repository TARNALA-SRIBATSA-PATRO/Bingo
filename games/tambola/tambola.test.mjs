import test from 'node:test';
import assert from 'node:assert/strict';
import game, {
  PRIZES, POINTS, PACE_MS, START_MS, LAST_CALL_MS, BOGEY_CALLS, TABLE_LIMIT,
  makeTicket, numbersOf, patternOf, satisfies, completedAt, columnRange, pointsOf,
} from './index.js';
import { botMove } from './bot.js';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const start = (players = ['a', 'b'], options = {}, seed = 1) => game.setup({ players, options, rng: mulberry32(seed), now: 1000 });
const tick = (s, now = 10000) => game.onDeadline(s, { rng: mulberry32(9), now });
const move = (s, p, m, now = 5000) => {
  assert.equal(game.validate(s, p, m), null, `${p} ${JSON.stringify(m)}`);
  return game.apply(s, p, m, { rng: mulberry32(9), now });
};
// A state where exactly these numbers have been called (the bag holds the rest).
function calledState(s, called) {
  const rest = Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !called.includes(n));
  return { ...s, called: called.slice(), bag: rest };
}
const ticketOf = (s, p, i = 0) => s.players[p].tickets[i];

test('tickets are valid for many seeds', () => {
  const rng = mulberry32(42);
  for (let k = 0; k < 20000; k++) {
    const t = makeTicket(rng);
    assert.equal(t.length, 3);
    for (const row of t) {
      assert.equal(row.length, 9);
      assert.equal(row.filter(Boolean).length, 5);
    }
    const all = numbersOf(t);
    assert.equal(new Set(all).size, 15);
    for (let c = 0; c < 9; c++) {
      const col = [t[0][c], t[1][c], t[2][c]].filter(Boolean);
      assert.ok(col.length >= 1 && col.length <= 3, `column ${c} has ${col.length}`);
      const [lo, hi] = columnRange(c);
      col.forEach((n, i) => {
        assert.ok(n >= lo && n <= hi);
        if (i) assert.ok(n > col[i - 1], 'column ascends');
      });
    }
  }
});

test('every number 1..90 can appear on a ticket', () => {
  const rng = mulberry32(7);
  const seen = new Set();
  for (let k = 0; k < 3000; k++) numbersOf(makeTicket(rng)).forEach((n) => seen.add(n));
  assert.equal(seen.size, 90);
});

test('setup: option values are clamped and tickets dealt', () => {
  const s = start(ids(5), { tickets: 7, pace: 'warp', autoMark: 'yes', calls: 'x' });
  assert.equal(s.players.p4.tickets.length, 1);
  assert.equal(s.pace, 'normal');
  assert.equal(s.autoMark, false);
  assert.equal(s.calls, 'names');
  assert.equal(start(['a', 'b'], { tickets: 2 }).players.a.tickets.length, 2);
  assert.equal(s.nextAt, 1000 + START_MS);
  assert.equal(new Set(s.bag).size, 90);
});

test('the same rng gives the same game', () => {
  assert.deepEqual(start(ids(4), {}, 5), start(ids(4), {}, 5));
  assert.notDeepEqual(start(ids(4), {}, 5).bag, start(ids(4), {}, 6).bag);
});

test('view hides the bag and every other ticket', () => {
  let s = start(['a', 'b', 'c'], { tickets: 2 });
  s = tick(s);
  const v = game.view(s, 'a');
  assert.equal(v.bag, undefined);
  assert.deepEqual(v.me.tickets, s.players.a.tickets);
  const json = JSON.stringify(v);
  assert.ok(!json.includes(JSON.stringify(s.players.b.tickets[0])));
  assert.ok(!json.includes(JSON.stringify(s.bag.slice(0, 5)).slice(1, -1)));
  assert.equal(game.view(s, null).me, null);
  assert.equal(game.view(s, 'nobody').me, null);
  assert.equal(game.view(s, '__proto__').me, null);
  v.me.tickets[0][0][0] = 99;
  assert.notEqual(s.players.a.tickets[0][0][0], 99);
});

test('the clock draws one number at a time, in bag order', () => {
  const s0 = start(['a', 'b'], { pace: 'fast' });
  assert.equal(game.deadline(s0), 1000 + START_MS);
  const s1 = tick(s0, 8000);
  assert.deepEqual(s1.called, [s0.bag[89]]);
  assert.equal(game.deadline(s1), 8000 + PACE_MS.fast);
  assert.equal(s0.called.length, 0, 'not mutated');
});

test('illegal and hostile moves are refused', () => {
  let s = start();
  const t = ticketOf(s, 'a');
  assert.equal(game.validate(s, 'a', { t: 'claim', prize: 'top' }), 'not-started');
  s = tick(s);
  for (const bad of [null, 5, 'claim', [], {}, { t: 'draw' }, { t: 'claim' }, { t: 'claim', prize: 'all' }, { t: 'claim', prize: '__proto__' },
    { t: 'mark', ticket: 1, n: 5, on: true }, { t: 'mark', ticket: '0', n: 5, on: true }, { t: 'mark', ticket: 0, n: 1.5, on: true },
    { t: 'mark', ticket: 0, n: 91, on: true }, { t: 'mark', ticket: 0, n: numbersOf(t)[0], on: 'yes' }]) {
    assert.ok(game.validate(s, 'a', bad), JSON.stringify(bad));
  }
  const notMine = Array.from({ length: 90 }, (_, i) => i + 1).find((n) => !numbersOf(t).includes(n));
  assert.equal(game.validate(s, 'a', { t: 'mark', ticket: 0, n: notMine, on: true }), 'not-on-ticket');
  const uncalled = numbersOf(t).find((n) => !s.called.includes(n));
  assert.equal(game.validate(s, 'a', { t: 'mark', ticket: 0, n: uncalled, on: true }), 'not-called');
  assert.equal(game.validate(s, 'zz', { t: 'claim', prize: 'top' }), 'not-a-player');
  assert.equal(game.validate(s, 'toString', { t: 'claim', prize: 'top' }), 'not-a-player');
  assert.equal(game.validate({ ...s, done: true }, 'a', { t: 'claim', prize: 'top' }), 'game-over');
});

test('marking and unmarking; auto mark does it for you', () => {
  let s = start();
  const n = numbersOf(ticketOf(s, 'a'))[3];
  s = calledState(s, [n]);
  s = move(s, 'a', { t: 'mark', ticket: 0, n, on: true });
  s = move(s, 'a', { t: 'mark', ticket: 0, n, on: true });
  assert.deepEqual(game.view(s, 'a').me.marks, [[n]]);
  assert.deepEqual(game.view(s, 'b').me.marks, [[]]);
  s = move(s, 'a', { t: 'mark', ticket: 0, n, on: false });
  assert.deepEqual(game.view(s, 'a').me.marks, [[]]);

  const auto = calledState(start(['a', 'b'], { autoMark: 'on' }), []);
  const m = numbersOf(ticketOf(auto, 'a'))[0];
  const later = calledState(auto, [m]);
  assert.deepEqual(game.view(later, 'a').me.marks, [[m]]);
  assert.equal(game.validate(later, 'a', { t: 'mark', ticket: 0, n: m, on: true }), 'auto-marking');
});

test('each pattern is checked against the called numbers', () => {
  const s = start();
  const t = ticketOf(s, 'a');
  assert.equal(patternOf(t, 'corners').length, 4);
  for (const prize of PRIZES) {
    const need = prize === 'early5' ? numbersOf(t).slice(4, 9) : patternOf(t, prize);
    assert.equal(satisfies(t, prize, new Set(need)), true, prize);
    assert.equal(satisfies(t, prize, new Set(need.slice(1))), false, prize);
    assert.equal(completedAt(t, prize, need), need.length, prize);
    assert.equal(completedAt(t, prize, need.slice(1)), null, prize);
  }
});

test('a true claim wins the prize; marks are not needed', () => {
  let s = start();
  s = calledState(s, patternOf(ticketOf(s, 'a'), 'top'));
  s = move(s, 'a', { t: 'claim', prize: 'top' });
  assert.deepEqual(s.prizes.top.winners, ['a']);
  assert.equal(s.event.type, 'win');
  assert.equal(pointsOf(s).a, POINTS.top);
  assert.equal(game.validate(s, 'a', { t: 'claim', prize: 'top' }), 'already-claimed');
});

test('a false claim is a bogey and blocks claims for a few numbers', () => {
  let s = tick(start());
  s = move(s, 'a', { t: 'claim', prize: 'full' });
  assert.equal(s.event.type, 'bogey');
  assert.deepEqual(s.prizes.full.winners, []);
  assert.equal(game.view(s, 'a').me.blocked, BOGEY_CALLS);
  assert.equal(game.validate(s, 'a', { t: 'claim', prize: 'top' }), 'blocked');
  assert.equal(game.validate(s, 'b', { t: 'claim', prize: 'top' }), null);
  for (let i = 0; i < BOGEY_CALLS; i++) s = tick(s);
  assert.equal(game.validate(s, 'a', { t: 'claim', prize: 'top' }), null);
});

test('claims on the same number split the prize; after the next draw it is gone', () => {
  let s = start(['a', 'b', 'c']);
  const called = [...new Set([...numbersOf(ticketOf(s, 'a')), ...numbersOf(ticketOf(s, 'b'))])];
  s = calledState(s, called);
  s = move(s, 'a', { t: 'claim', prize: 'early5' });
  s = move(s, 'b', { t: 'claim', prize: 'early5' });
  assert.equal(pointsOf(s).a, POINTS.early5 / 2);
  assert.equal(pointsOf(s).b, POINTS.early5 / 2);
  const after = tick(s);
  assert.equal(game.validate(after, 'c', { t: 'claim', prize: 'early5' }), 'prize-gone');
  assert.equal(game.view(after, 'c').prizes.early5.open, false);
});

test('full house ends the game after a short wait', () => {
  let s = start();
  s = calledState(s, numbersOf(ticketOf(s, 'a')));
  s = move(s, 'a', { t: 'claim', prize: 'full' }, 7000);
  assert.equal(game.deadline(s), 7000 + LAST_CALL_MS);
  assert.equal(game.view(s, 'a').lastCall, true);
  assert.equal(game.result(s), null);
  s = tick(s);
  assert.equal(s.done, true);
  assert.equal(s.called.length, 15, 'no further number drawn');
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: POINTS.full, b: 0 } });
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.deadline(s), null);
});

test('with no claims all 90 are drawn and the game is a draw', () => {
  let s = start(['a', 'b']);
  for (let i = 0; i < 91; i++) s = tick(s);
  assert.equal(s.done, true);
  assert.equal(new Set(s.called).size, 90);
  assert.equal(game.result(s).draw, true);
});

test('a player leaving: the game goes on, or the last one wins', () => {
  let s = tick(start(['a', 'b', 'c']));
  s = game.removePlayer(s, 'c', {});
  assert.deepEqual(game.actors(s), ['a', 'b']);
  assert.equal(game.validate(s, 'c', { t: 'claim', prize: 'top' }), 'not-a-player');
  assert.equal(game.result(s), null);
  assert.equal(game.removePlayer(s, 'zz', {}), s);
  s = game.removePlayer(s, 'a', {});
  assert.deepEqual(game.result(s).winners, ['b']);
});

function playGame(levels, seed, options = {}) {
  const rng = mulberry32(seed);
  const players = ids(levels.length);
  let s = game.setup({ players, options, rng, now: 0 });
  let slowest = 0;
  for (let step = 0; step < 100 && !s.done; step++) {
    s = game.onDeadline(s, { rng, now: 0 });
    // Claims land in think-time order, all before the next number.
    for (let again = true; again && !s.done;) {
      again = false;
      const order = players.map((id, i) => {
        const view = game.view(s, id);
        const t0 = performance.now();
        const out = levels[i] === 'random' ? randomBot(view, rng) : botMove(view, id, levels[i], rng);
        slowest = Math.max(slowest, performance.now() - t0);
        return { id, ...out };
      }).filter((o) => o.move).sort((a, b) => a.thinkMs - b.thinkMs);
      for (const o of order) {
        const err = game.validate(s, o.id, o.move);
        if (levels[Number(o.id.slice(1))] !== 'random') assert.ok(!err || err === 'prize-gone' || err === 'game-over', `bot move refused: ${err}`);
        if (err) continue;
        s = game.apply(s, o.id, o.move, { rng, now: 0 });
        if (levels[Number(o.id.slice(1))] !== 'random') {
          assert.equal(s.event.type, 'win', 'a bot never calls bogey');
          again = true;
        }
      }
    }
  }
  return { s, result: game.result(s), slowest };
}
// Claims something at random now and then.
function randomBot(view, rng) {
  const open = PRIZES.filter((k) => view.prizes[k].open);
  if (!view.me || view.me.blocked || !open.length || rng() > 0.25) return { move: null, thinkMs: 0 };
  return { move: { t: 'claim', prize: open[Math.floor(rng() * open.length)] }, thinkMs: 200 + rng() * 3000 };
}

function winShare(a, b, games) {
  let won = 0;
  let slowest = 0;
  for (let i = 0; i < games; i++) {
    const swap = i % 2 === 1;
    const out = playGame(swap ? [b, a] : [a, b], 300 + i);
    slowest = Math.max(slowest, out.slowest);
    const w = out.result.winners;
    won += out.result.draw || w.length === 2 ? 0.5 : w[0] === (swap ? 'p1' : 'p0') ? 1 : 0;
  }
  return { share: won / games, slowest };
}

test('hard beats easy and random over 200 games, and bots are quick', () => {
  const easy = winShare('hard', 'easy', 200);
  const random = winShare('hard', 'random', 200);
  console.log(`hard vs easy ${(easy.share * 100).toFixed(1)}%, hard vs random ${(random.share * 100).toFixed(1)}%, slowest move ${easy.slowest.toFixed(2)} ms`);
  assert.ok(easy.share > 0.65);
  assert.ok(random.share > 0.7);
  assert.ok(easy.slowest < 100);
});

test(`full games finish from 2 to ${TABLE_LIMIT} players, with two tickets`, () => {
  for (const n of [2, 3, 7, game.maxPlayers, TABLE_LIMIT]) {
    const { s, result } = playGame(Array.from({ length: n }, (_, i) => ['easy', 'medium', 'hard'][i % 3]), n, { tickets: 2 });
    assert.equal(s.done, true);
    assert.equal(Object.keys(result.scores).length, n);
    const total = Object.values(result.scores).reduce((a, b) => a + b, 0);
    assert.ok(total > 0 && total <= Object.values(POINTS).reduce((a, b) => a + b, 0) + 1);
    assert.ok(JSON.stringify(game.view(s, 'p0')).length < 8000);
  }
});
