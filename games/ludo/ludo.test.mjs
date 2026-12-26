// node --test games/ludo/ludo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, {
  absCell, isSafeCell, legalTokens, SAFE_CELLS, BASE, HOME, AWAY_AFTER, AWAY_MS, simpleChoice,
} from './index.js';
import { botMove, hardChoice, mediumChoice } from './bot.js';
import { playGame, versus } from '../../tools/train-ludo.mjs';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// rng that returns the die faces given (1..6), then 0.
const dice = (...faces) => { const q = faces.slice(); return () => (q.length ? (q.shift() - 1) / 6 + 0.01 : 0); };
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

const P2 = ['a', 'b'];
const P4 = ['a', 'b', 'c', 'd'];
const setup = (players = P4, options = {}) => game.setup({ players, options, rng: () => 0, now: 0 });
// Put the state into a given position for `who` and set it to their roll.
function withTokens(s, map, turn = s.turn) {
  const t = JSON.parse(JSON.stringify(s));
  Object.assign(t.tokens, map);
  t.turn = turn; t.phase = 'roll'; t.legal = []; t.sixes = 0;
  return t;
}
const roll = (s, pid, face, now = 1000) => game.apply(s, pid, { type: 'roll' }, { rng: dice(face), now });

test('track geometry per colour: starts, stars, wrap, opposite seats', () => {
  const s4 = setup();
  assert.deepEqual(Object.values(s4.seats), [0, 1, 2, 3]);
  assert.deepEqual(Object.values(setup(P2).seats), [0, 2]);
  assert.deepEqual(Object.values(setup(['a', 'b', 'c']).seats), [0, 1, 2]);
  for (let seat = 0; seat < 4; seat++) {
    assert.equal(absCell(seat, 0), seat * 13);
    assert.ok(isSafeCell(absCell(seat, 0)));
    assert.ok(isSafeCell(absCell(seat, 8)));
    assert.equal(absCell(seat, 50), (seat * 13 + 50) % 52); // last track cell before the home column
    assert.equal(absCell(seat, 51), null);
    assert.equal(absCell(seat, BASE), null);
    const cells = new Set();
    for (let p = 0; p <= 50; p++) cells.add(absCell(seat, p));
    assert.equal(cells.size, 51);
  }
  assert.equal(SAFE_CELLS.length, 8);
});

test('release needs a 6, which also grants another roll', () => {
  let s = setup();
  s = roll(s, 'a', 3);
  assert.equal(s.turn, 'b'); // no legal move, passed
  assert.equal(s.lastRoll.pass, true);
  s = setup();
  s = roll(s, 'a', 6); // all four in base: one distinct move, played automatically
  assert.deepEqual(s.tokens.a, [0, BASE, BASE, BASE]);
  assert.equal(s.turn, 'a');
  assert.equal(s.phase, 'roll');
  assert.equal(s.lastMove.auto, true);
});

test('three 6s in a row forfeit the turn', () => {
  let s = withTokens(setup(), { a: [5, 10, BASE, BASE] }, 'a');
  s = roll(s, 'a', 6); assert.equal(s.phase, 'move');
  s = game.apply(s, 'a', { type: 'move', token: 0 }, { now: 1 });
  assert.equal(s.turn, 'a');
  s = roll(s, 'a', 6);
  s = game.apply(s, 'a', { type: 'move', token: 0 }, { now: 1 });
  assert.equal(s.sixes, 2);
  const before = s.tokens.a.slice();
  s = roll(s, 'a', 6);
  assert.equal(s.lastRoll.forfeit, true);
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.tokens.a, before);
});

test('capture on a plain cell sends the token home to base and grants a roll', () => {
  // a at rel 2 (abs 2), b (seat 1) at rel 44 -> abs (13+44)%52 = 5.
  let s = withTokens(setup(), { a: [2, BASE, BASE, BASE], b: [44, BASE, BASE, BASE] }, 'a');
  assert.equal(absCell(1, 44), 5);
  s = roll(s, 'a', 3);
  assert.equal(s.tokens.a[0], 5);
  assert.equal(s.tokens.b[0], BASE);
  assert.deepEqual(s.lastMove.captured, [{ player: 'b', token: 0, from: 44 }]);
  assert.equal(s.turn, 'a');
  assert.equal(s.phase, 'roll');
});

test('no capture on safe cells (stars and start cells)', () => {
  // b at abs 8 (star): rel (8 - 13 + 52) % 52 = 47.
  let s = withTokens(setup(), { a: [5, BASE, BASE, BASE], b: [47, BASE, BASE, BASE] }, 'a');
  assert.equal(absCell(1, 47), 8);
  s = roll(s, 'a', 3);
  assert.equal(s.tokens.a[0], 8);
  assert.equal(s.tokens.b[0], 47);
  assert.equal(s.turn, 'b');
  // b's start cell is safe too: a token of a on abs 13 is not captured when b releases.
  s = withTokens(setup(), { a: [13, BASE, BASE, BASE], b: [BASE, BASE, BASE, BASE] }, 'b');
  s = roll(s, 'b', 6);
  assert.equal(s.tokens.b[0], 0);
  assert.equal(s.tokens.a[0], 13);
});

test('exact roll needed to reach home; reaching home grants a roll', () => {
  assert.deepEqual(legalTokens([53, BASE, BASE, BASE], 4), []);
  assert.deepEqual(legalTokens([53, BASE, BASE, BASE], 3), [0]);
  let s = withTokens(setup(), { a: [53, BASE, BASE, BASE] }, 'a');
  s = roll(s, 'a', 5);
  assert.equal(s.tokens.a[0], 53);
  assert.equal(s.turn, 'b');
  s = withTokens(setup(), { a: [53, 20, BASE, BASE] }, 'a');
  s = roll(s, 'a', 3);
  assert.equal(s.phase, 'move');
  s = game.apply(s, 'a', { type: 'move', token: 0 }, { now: 1 });
  assert.equal(s.tokens.a[0], HOME);
  assert.equal(s.turn, 'a');
  assert.deepEqual(s.lastMove.path, [54, 55, 56]);
});

test('auto-move when one distinct move, pass when none, choice otherwise', () => {
  let s = withTokens(setup(), { a: [10, BASE, BASE, BASE] }, 'a');
  s = roll(s, 'a', 4);
  assert.equal(s.tokens.a[0], 14);
  assert.equal(s.turn, 'b');
  s = withTokens(setup(), { a: [10, 20, BASE, BASE] }, 'a');
  s = roll(s, 'a', 4);
  assert.equal(s.phase, 'move');
  assert.deepEqual(s.legal, [0, 1]);
  s = withTokens(setup(), { a: [10, 10, BASE, BASE] }, 'a');
  s = roll(s, 'a', 2);
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.tokens.a.slice(0, 2).sort(), [10, 12]);
});

test('quick mode: one token starts out, first token home wins', () => {
  let s = setup(P2, { mode: 'quick' });
  assert.deepEqual(s.tokens.a, [0, BASE, BASE, BASE]);
  s = withTokens(s, { a: [54, BASE, BASE, BASE] }, 'a');
  s = roll(s, 'a', 2);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['a']);
});

test('classic: first to finish wins by default; finish=all ranks everyone', () => {
  let s = withTokens(setup(), { a: [HOME, HOME, HOME, 55] }, 'a');
  s = roll(s, 'a', 1);
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['a']);
  assert.equal(game.result(s).ranks.length, 4);

  s = withTokens(setup(P4, { finish: 'all' }), { a: [HOME, HOME, HOME, 55], b: [HOME, HOME, HOME, 54] }, 'a');
  s = roll(s, 'a', 1);
  assert.equal(s.phase, 'roll');
  assert.deepEqual(s.ranks, ['a']);
  assert.equal(s.turn, 'b');
  s = roll(s, 'b', 2);
  assert.deepEqual(s.ranks, ['a', 'b']);
  assert.equal(s.turn, 'c'); // a and b are skipped from now on
  s = game.removePlayer(s, 'd', { now: 5 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).ranks, ['a', 'b', 'c']);
  assert.deepEqual(game.result(s).winners, ['a']);
});

test('options are validated', () => {
  assert.throws(() => setup(P2, { mode: 'turbo' }), /bad-option-mode/);
  assert.throws(() => setup(P2, { turnTime: 60 }), /bad-option-turnTime/);
  assert.throws(() => setup(P2, { finish: 1 }), /bad-option-finish/);
  assert.throws(() => setup(['a']), /bad-players/);
  assert.throws(() => setup(['a', 'b', 'c', 'd', 'e']), /bad-players/);
  assert.throws(() => setup(['a', 'a']), /bad-players/);
  assert.equal(setup(P2, { turnTime: '30' }).options.turnTime, 30);
});

test('timeouts: auto roll then simple move; three in a row mark away and shorten the clock', () => {
  let s = withTokens(setup(), { a: [10, 30, BASE, BASE] }, 'a');
  s.deadline = 15000;
  assert.equal(game.deadline(s), 15000);
  s = game.onDeadline(s, { rng: dice(4), now: 15000 });
  assert.equal(s.tokens.a[1], 34); // furthest token advanced
  assert.equal(s.turn, 'b');
  assert.equal(s.timeouts.a, 1);
  // A move made in time resets the count.
  let t = withTokens(setup(), {}, 'a');
  for (let k = 0; k < AWAY_AFTER; k++) {
    t = withTokens(t, {}, 'a');
    t = game.onDeadline(t, { rng: dice(2), now: 1 });
  }
  assert.equal(t.away.a, true);
  t = withTokens(t, {}, 'a');
  t = game.onDeadline(t, { rng: dice(6), now: 100 }); // release, extra roll on the away clock
  assert.equal(t.turn, 'a');
  assert.equal(t.deadline, 100 + AWAY_MS);
  t = game.apply(t, 'a', { type: 'roll' }, { rng: dice(1), now: 200 });
  assert.equal(t.away.a, false);
  assert.equal(t.timeouts.a, 0);
  // Deadline in the move phase plays the simple choice.
  let u = withTokens(setup(), { a: [10, 30, BASE, BASE] }, 'a');
  u = roll(u, 'a', 2);
  u = game.onDeadline(u, { rng: () => 0, now: 2 });
  assert.equal(u.tokens.a[1], 32);
});

test('removePlayer: tokens leave, turn moves on, last one wins', () => {
  let s = setup(['a', 'b', 'c']);
  s = game.removePlayer(s, 'a', { now: 9 });
  assert.equal(s.tokens.a, null);
  assert.equal(s.turn, 'b');
  assert.equal(game.view(s, 'b').gone.a, true);
  assert.equal(game.validate(s, 'a', { type: 'roll' }), 'not-a-player');
  s = game.removePlayer(s, 'c', { now: 9 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['b']);
  assert.equal(game.removePlayer(s, 'b'), s);
});

test('hostile input is rejected', () => {
  const s = setup();
  const bad = [null, 1, 'roll', [], {}, { type: 'roll', x: 1 }, { type: 'jump' }, { type: 'move' },
    { type: 'move', token: '0' }, { type: 'move', token: 1.5 }, { type: 'move', token: -1 }, { type: 'move', token: 9 },
    { type: 'move', token: 0, extra: 1 }];
  for (const m of bad) assert.ok(game.validate(s, 'a', m), JSON.stringify(m));
  assert.equal(game.validate(s, 'a', { type: 'move', token: 0 }), 'roll-first');
  assert.equal(game.validate(s, 'b', { type: 'roll' }), 'not-your-turn');
  assert.equal(game.validate(s, 'zz', { type: 'roll' }), 'not-a-player');
  assert.throws(() => game.apply(s, 'a', { type: 'move', token: 0 }), /roll-first/);
  let m = withTokens(s, { a: [10, BASE, 20, BASE] }, 'a');
  m = roll(m, 'a', 3);
  assert.equal(game.validate(m, 'a', { type: 'roll' }), 'not-roll-phase');
  assert.equal(game.validate(m, 'a', { type: 'move', token: 1 }), 'token-cannot-move');
  assert.equal(game.validate(m, 'a', { type: 'move', token: 2 }), null);
  const over = { ...m, phase: 'over' };
  assert.equal(game.validate(over, 'a', { type: 'move', token: 2 }), 'game-over');
});

test('purity: no mutation, JSON round trip, rng only from ctx', () => {
  const realRandom = Math.random, realNow = Date.now;
  Math.random = () => { throw new Error('Math.random used'); };
  Date.now = () => { throw new Error('Date.now used'); };
  try {
    const rng = mulberry32(3);
    let s = deepFreeze(game.setup({ players: P4, options: {}, rng, now: 0 }));
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
      const pid = game.actors(s)[0];
      const v = game.view(s, pid);
      const { move } = botMove(v, pid, 'hard', rng);
      const n = game.apply(s, pid, move, { rng, now: i });
      assert.deepEqual(JSON.parse(JSON.stringify(n)), n);
      s = deepFreeze(n);
      if (i % 50 === 0) s = deepFreeze(game.onDeadline(s, { rng, now: i }));
    }
    // Same seed, same game.
    const a = playGame([0, 1, 2, 3].map(() => (st, pid, legal) => legal[0]), mulberry32(9));
    const b = playGame([0, 1, 2, 3].map(() => (st, pid, legal) => legal[0]), mulberry32(9));
    assert.deepEqual(a, b);
  } finally {
    Math.random = realRandom; Date.now = realNow;
  }
});

test('view shape', () => {
  const v = game.view(setup(P2), null);
  for (const k of ['phase', 'players', 'seats', 'tokens', 'turn', 'die', 'legal', 'rollSeq', 'lastRoll', 'lastMove', 'ranks', 'winner', 'mode', 'finish', 'turnTime', 'deadline', 'away', 'gone']) {
    assert.ok(k in v, k);
  }
  assert.deepEqual(game.actors(setup(P2)), ['a']);
});

// ---- bots ----
const greedy = (st, pid, legal) => hardChoice(st, pid, legal, st.die);
const heur = (st, pid, legal) => simpleChoice(st, pid, legal, st.die);
const rand = (rng) => (st, pid, legal) => legal[Math.floor(rng() * legal.length)];
function winRate(n, opp, games, seed) {
  const rng = mulberry32(seed);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % n;
    const pickers = Array.from({ length: n }, (_, i) => (i === seat ? greedy : opp(rng)));
    if (playGame(pickers, rng).winner === 'p' + seat) wins++;
  }
  return wins / games;
}

test('hard bot beats 3 random bots in > 45% of 4-player games', () => {
  const r = winRate(4, rand, 800, 11);
  assert.ok(r > 0.45, `win rate ${r}`);
});
test('hard bot beats the heuristic: > 35% in 4-player, > 58% heads-up', () => {
  const r4 = winRate(4, () => heur, 800, 12);
  const r2 = winRate(2, () => heur, 800, 13);
  assert.ok(r4 > 0.35, `4p ${r4}`);
  assert.ok(r2 > 0.58, `2p ${r2}`);
});

test('levels are ordered: hard beats medium (heads-up and 2 v 2)', () => {
  const r = versus(greedy, (st, pid, legal) => mediumChoice(st, pid, legal, st.die), 800, 21);
  assert.ok(r.heads > 0.5 && r.teams > 0.52, JSON.stringify(r));
});

test('bots: legal moves, roll phase, under 5 ms, think time 550-1600', () => {
  const rng = mulberry32(5);
  let s = game.setup({ players: P4, options: {}, rng, now: 0 });
  let worst = 0, moves = 0;
  for (let i = 0; i < 3000 && s.phase !== 'over'; i++) {
    const pid = s.turn;
    const v = game.view(s, pid);
    const diff = ['easy', 'medium', 'hard', 'hard'][s.players.indexOf(pid)];
    const t0 = performance.now();
    const { move, thinkMs } = botMove(v, pid, diff, rng);
    worst = Math.max(worst, performance.now() - t0);
    assert.ok(thinkMs >= 550 && thinkMs <= 1600, `thinkMs ${thinkMs}`);
    assert.equal(game.validate(s, pid, move), null);
    s = game.apply(s, pid, move, { rng, now: i });
    moves++;
  }
  assert.equal(s.phase, 'over');
  assert.ok(worst < 5, `slowest ${worst} ms`);
  assert.deepEqual(botMove(game.view(s, 'a'), 'a', 'hard').move, null);
});

test('policy.json is small', () => {
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60 * 1024);
});
