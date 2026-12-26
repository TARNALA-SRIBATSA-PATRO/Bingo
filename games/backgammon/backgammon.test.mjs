// node --test games/backgammon/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { START, legalSteps, pipCount, AWAY_AFTER, AWAY_MS, GAMEOVER_MS } from './index.js';
import { botMove } from './bot.js';
import { mulberry32, match, picker } from '../../tools/train-backgammon.mjs';

// rng returning the given die faces (1..6) in order, then 0 (a 1).
const dice = (...faces) => { const q = faces.slice(); return () => (q.length ? (q.shift() - 1) / 6 + 0.01 : 0); };
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const P = ['a', 'b'];
const setup = (opts = {}, rng = dice(3, 1)) => game.setup({ players: P, options: opts, rng, now: 0 });

// A state where `turn` is about to roll with the given board.
function position({ points, bar = [0, 0], off = [0, 0], turn = 'a', opts = {} }) {
  const s = JSON.parse(JSON.stringify(setup(opts)));
  s.points = points.slice(); s.bar = bar.slice(); s.off = off.slice();
  s.turn = turn; s.phase = 'roll'; s.dice = null; s.remaining = []; s.legal = []; s.steps = 0; s.turnStart = null;
  return s;
}
const board = (map) => { const p = new Array(24).fill(0); for (const [i, n] of Object.entries(map)) p[i] = n; return p; };
const roll = (s, pid, a, b, now = 1000) => game.apply(s, pid, { type: 'roll' }, { rng: dice(a, b), now });
const mv = (s, pid, from, to, now = 1000) => game.apply(s, pid, { type: 'move', from, to }, { now });
const has = (legal, from, to) => legal.some((l) => l.from === from && l.to === to);
const sum = (pts, sign) => pts.reduce((a, x) => a + (Math.sign(x) === sign ? Math.abs(x) : 0), 0);

test('start position: 15 checkers each, mirrored, 167 pips', () => {
  assert.equal(sum(START, 1), 15);
  assert.equal(sum(START, -1), 15);
  for (let i = 0; i < 24; i++) assert.equal(START[i] + START[23 - i], 0);
  assert.equal(pipCount(START, [0, 0], 0), 167);
  assert.equal(pipCount(START, [0, 0], 1), 167);
});

test('opening roll: higher die starts and plays both dice; ties re-roll; deterministic', () => {
  let s = setup({}, dice(3, 1));
  assert.equal(s.turn, 'a'); assert.equal(s.phase, 'move');
  assert.deepEqual(s.dice, [3, 1]); assert.deepEqual(s.remaining, [3, 1]);
  assert.equal(s.lastRoll.opening, true);
  s = setup({}, dice(2, 5));
  assert.equal(s.turn, 'b'); assert.deepEqual(s.remaining, [2, 5]);
  s = setup({}, dice(4, 4, 6, 2));
  assert.equal(s.turn, 'a'); assert.deepEqual(s.dice, [6, 2]);
  const r1 = mulberry32(9), r2 = mulberry32(9);
  assert.deepEqual(game.setup({ players: P, rng: r1 }), game.setup({ players: P, rng: r2 }));
  // constant rng (every pair equal) still terminates with different dice
  s = game.setup({ players: P, rng: () => 0 });
  assert.notEqual(s.dice[0], s.dice[1]);
});

test('directions: seat 0 moves down, seat 1 moves up; legal steps are first steps of full plays', () => {
  const s = setup({}, dice(3, 1)); // a: 3-1
  assert.ok(has(s.legal, 7, 4)); assert.ok(has(s.legal, 5, 4)); assert.ok(has(s.legal, 23, 22)); assert.ok(has(s.legal, 12, 9));
  assert.ok(s.legal.every((l) => l.to < l.from));
  const t = setup({}, dice(1, 3)); // b: 3-1
  assert.ok(has(t.legal, 16, 19)); assert.ok(t.legal.every((l) => l.to > l.from));
});

test('bar: must enter first; blocked points; entering lands at 24 - d (seat 0) or d - 1 (seat 1)', () => {
  const pts = board({ 5: 14, 18: -2, 0: -13 });
  let s = position({ points: pts, bar: [1, 0] });
  s = roll(s, 'a', 6, 5);
  assert.ok(s.legal.every((l) => l.from === 'bar'));
  assert.deepEqual(s.legal.map((l) => l.to), [19]); // 18 blocked
  const s1 = position({ points: board({ 18: -14, 5: 2, 2: 13 }), bar: [0, 1], turn: 'b' });
  const r = roll(s1, 'b', 3, 4);
  assert.ok(r.legal.every((l) => l.from === 'bar'));
  assert.deepEqual(r.legal.map((l) => l.to), [3]); // idx 2 (a 3) is blocked by a's 13
});

test('no legal move at all: the roll passes the turn', () => {
  const pts = board({ 18: -2, 19: -2, 20: -2, 21: -2, 22: -2, 23: -2, 5: 14, 0: -3 });
  let s = position({ points: pts, bar: [1, 0] });
  s = roll(s, 'a', 4, 2);
  assert.equal(s.turn, 'b'); assert.equal(s.phase, 'roll'); assert.equal(s.lastRoll.pass, true);
});

test('hitting a blot sends it to the bar', () => {
  const pts = board({ 10: 1, 5: 14, 7: -1, 18: -14 });
  let s = position({ points: pts });
  s = roll(s, 'a', 3, 1);
  s = mv(s, 'a', 10, 7);
  assert.equal(s.points[7], 1); assert.deepEqual(s.bar, [0, 1]);
  assert.equal(s.lastMove.hit, true); assert.equal(s.lastMove.die, 3);
});

test('must use both dice when possible; higher die when only one can be used', () => {
  // Entering with 6 then the 1 is blocked; entering with 1 lets the 6 be played: only the 1 is legal.
  const both = legalSteps(board({ 0: 13, 7: 1, 17: -2, 6: -2, 12: -11 }), [1, 0], [0, 0], 0, [6, 1]);
  assert.deepEqual(both.map((l) => [l.from, l.to, l.die]), [['bar', 23, 1]]);
  // Only one die can be played and either could: the higher must be.
  // 10 -> 4 or 10 -> 7 are each fine alone, but either way the other die would land on the block at 1.
  const hi = legalSteps(board({ 10: 1, 0: 14, 1: -2 }), [0, 0], [0, 0], 0, [6, 3]);
  assert.deepEqual(hi.map((l) => [l.from, l.to, l.die]), [[10, 4, 6]]);
  const lo = legalSteps(board({ 10: 1, 0: 14, 4: -2, 1: -2 }), [0, 0], [0, 0], 0, [6, 3]);
  // the 6 cannot be played at all: the 3 is
  assert.deepEqual(lo.map((l) => [l.from, l.to, l.die]), [[10, 7, 3]]);
});

test('bearing off: only with all checkers home; exact die, or higher die from the highest point', () => {
  assert.equal(legalSteps(board({ 6: 1, 2: 14 }), [0, 0], [0, 0], 0, [3]).some((l) => l.to === 'off'), false);
  const L = legalSteps(board({ 3: 2, 1: 3 }), [0, 0], [0, 10], 0, [6]);
  assert.deepEqual(L.map((l) => [l.from, l.to]), [[3, 'off']]); // 1 cannot use the 6 while 3 is occupied
  const ex = legalSteps(board({ 3: 2, 1: 3 }), [0, 0], [0, 10], 0, [2]);
  assert.ok(has(ex, 1, 'off')); assert.ok(has(ex, 3, 1));
  // seat 1 bears off above 23
  const s1 = legalSteps(board({ 22: -2, 20: -3 }), [0, 0], [0, 10], 1, [2]);
  assert.ok(has(s1, 22, 'off')); assert.ok(has(s1, 20, 22));
  // bear-off with two possible dice picks the smaller one
  let s = position({ points: board({ 1: 1, 0: 1, 18: -15 }), off: [13, 0] });
  s = roll(s, 'a', 5, 2);
  s = mv(s, 'a', 1, 'off');
  assert.equal(s.lastMove.die, 2);
});

test('doubles give four steps, then the turn passes', () => {
  let s = position({ points: START.slice() });
  s = roll(s, 'a', 2, 2);
  assert.deepEqual(s.remaining, [2, 2, 2, 2]);
  for (let k = 0; k < 4; k++) { assert.equal(s.turn, 'a'); s = mv(s, 'a', s.legal[0].from, s.legal[0].to); }
  assert.equal(s.turn, 'b'); assert.equal(s.phase, 'roll');
});

test('undo restores the turn start, including a hit', () => {
  let s = position({ points: board({ 10: 1, 13: 1, 5: 13, 7: -1, 18: -14 }) });
  s = roll(s, 'a', 3, 1);
  const before = JSON.parse(JSON.stringify({ p: s.points, b: s.bar, r: s.remaining }));
  assert.equal(game.view(s, 'a').canUndo, false);
  assert.equal(game.validate(s, 'a', { type: 'undo' }), 'nothing-to-undo');
  s = mv(s, 'a', 10, 7);
  assert.equal(game.view(s, 'a').canUndo, true);
  s = game.apply(s, 'a', { type: 'undo' }, { now: 1 });
  assert.deepEqual({ p: s.points, b: s.bar, r: s.remaining }, before);
  assert.equal(s.lastMove.undo, true); assert.equal(s.turn, 'a'); assert.equal(s.phase, 'move');
});

function finishing(bMap, bOff, bBar = 0, opts = {}) {
  const s = position({ points: board({ 0: 1, ...bMap }), off: [14, bOff], bar: [0, bBar], opts });
  return mv(roll(s, 'a', 1, 2), 'a', 0, 'off');
}

test('scoring: single, gammon, backgammon', () => {
  let s = finishing({ 18: -14 }, 1);
  assert.equal(s.phase, 'over'); assert.equal(s.winner, 'a');
  assert.deepEqual(s.lastGame, { winner: 'a', kind: 'single', points: 1 });
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: 1, b: 0 } });
  s = finishing({ 18: -15 }, 0);
  assert.equal(s.lastGame.kind, 'gammon'); assert.equal(s.score.a, 2);
  s = finishing({ 18: -14, 3: -1 }, 0);
  assert.equal(s.lastGame.kind, 'backgammon'); assert.equal(s.score.a, 3);
  s = finishing({ 18: -14 }, 0, 1);
  assert.equal(s.lastGame.kind, 'backgammon');
});

test('match to 3: gameover pause, then onDeadline deals the next game; score carries', () => {
  let s = finishing({ 18: -14 }, 1, 0, { match: 3 });
  assert.equal(s.phase, 'gameover'); assert.equal(s.deadline, 1000 + GAMEOVER_MS);
  assert.equal(game.result(s), null);
  assert.equal(game.validate(s, 'a', { type: 'roll' }), 'between-games');
  assert.deepEqual(game.actors(s), []);
  s = game.onDeadline(s, { rng: dice(2, 5), now: 6000 });
  assert.equal(s.gameNo, 2); assert.equal(s.turn, 'b'); assert.equal(s.phase, 'move');
  assert.deepEqual(s.points, START); assert.deepEqual(s.score, { a: 1, b: 0 });
  // play out the match randomly through the public API
  const rng = mulberry32(4);
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 20000) {
    if (s.phase === 'gameover') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
    const pid = game.actors(s)[0];
    const m = s.phase === 'roll' ? { type: 'roll' } : { type: 'move', from: s.legal[0].from, to: s.legal[0].to };
    s = game.apply(s, pid, m, { rng, now: 0 });
  }
  assert.equal(s.phase, 'over');
  assert.ok(s.score[s.winner] >= 3);
});

test('doubling cube: offer, take, ownership, drop, Crawford', () => {
  const opts = { cube: 'on', match: 3 };
  let s = position({ points: START.slice(), opts });
  assert.equal(game.validate(position({ points: START.slice() }), 'a', { type: 'double' }), 'no-cube');
  s = game.apply(s, 'a', { type: 'double' }, { now: 5 });
  assert.equal(s.phase, 'double'); assert.equal(s.turn, 'b'); assert.equal(s.cube.offeredBy, 'a');
  assert.deepEqual(game.actors(s), ['b']);
  assert.equal(game.validate(s, 'b', { type: 'roll' }), 'answer-double');
  assert.equal(game.validate(s, 'a', { type: 'take' }), 'not-your-turn');
  let t = game.apply(s, 'b', { type: 'take' }, { now: 6 });
  assert.equal(t.cube.value, 2); assert.equal(t.cube.owner, 'b'); assert.equal(t.turn, 'a'); assert.equal(t.phase, 'roll');
  assert.equal(game.validate(t, 'a', { type: 'double' }), 'not-cube-owner');
  // drop: the doubler wins the undoubled value
  const d = game.apply(s, 'b', { type: 'drop' }, { now: 6 });
  assert.equal(d.phase, 'gameover'); assert.deepEqual(d.lastGame, { winner: 'a', kind: 'single', points: 1, dropped: true });
  // cube value multiplies the game result
  t = JSON.parse(JSON.stringify(t));
  t.points = board({ 0: 1, 18: -15 }); t.off = [14, 0];
  t = mv(roll(t, 'a', 1, 2), 'a', 0, 'off');
  assert.equal(t.lastGame.points, 4); // gammon x 2
  assert.equal(t.phase, 'over'); assert.equal(t.score.a, 4);
  // Crawford: a reaches 2 of 3 -> the next game has no doubling, the one after does
  let c = position({ points: board({ 0: 1, 18: -14 }), off: [14, 1], opts });
  c.score = { a: 1, b: 0 };
  c = mv(roll(c, 'a', 1, 2), 'a', 0, 'off');
  assert.deepEqual(c.score, { a: 2, b: 0 });
  c = game.onDeadline(c, { rng: dice(5, 2), now: 1 });
  assert.equal(c.crawford, true); assert.equal(game.view(c, 'a').crawford, true);
  c.phase = 'roll'; c.turn = 'b';
  assert.equal(game.validate(c, 'b', { type: 'double' }), 'crawford');
  c.phase = 'gameover'; c.score = { a: 2, b: 1 };
  c = game.onDeadline(c, { rng: dice(5, 2), now: 1 });
  assert.equal(c.crawford, false);
});

function playTurn(s, pid, now) {
  s = game.apply(s, pid, { type: 'roll' }, { rng: dice(2, 1), now });
  while (s.turn === pid && s.phase === 'move') s = game.apply(s, pid, { type: 'move', from: s.legal[0].from, to: s.legal[0].to }, { now });
  return s;
}

test('timeouts: auto roll and play, double auto-taken, away after three', () => {
  let s = position({ points: START.slice() });
  s.deadline = 100;
  s = game.onDeadline(s, { rng: dice(6, 5), now: 100 });
  assert.equal(s.turn, 'b'); assert.equal(s.timeouts.a, 1);
  assert.equal(s.lastRoll.auto, true); assert.equal(s.lastMove.auto, true);
  assert.equal(sum(s.points, 1), 15);
  // a move-phase timeout finishes the turn
  s = roll(s, 'b', 4, 2, 200);
  s = game.onDeadline(s, { rng: dice(1, 1), now: 300 });
  assert.equal(s.turn, 'a'); assert.equal(s.timeouts.b, 1);
  for (let k = 0; k < AWAY_AFTER - 1; k++) {
    s = game.onDeadline(s, { rng: dice(3, 2), now: 400 }); // a times out again
    assert.equal(s.turn, 'b');
    s = playTurn(s, 'b', 400); // b plays: its counter resets
    assert.equal(s.timeouts.b, 0);
  }
  assert.equal(s.away.a, true); assert.equal(s.timeouts.a, AWAY_AFTER);
  assert.equal(s.turn, 'a'); assert.equal(s.deadline, 400 + AWAY_MS);
  s = game.apply(s, 'a', { type: 'roll' }, { rng: dice(3, 1), now: 500 });
  assert.equal(s.away.a, false); assert.equal(s.timeouts.a, 0);
  // double-phase timeout = take
  let d = position({ points: START.slice(), opts: { cube: 'on' } });
  d = game.apply(d, 'a', { type: 'double' }, { now: 1 });
  d = game.onDeadline(d, { now: 2 });
  assert.equal(d.cube.value, 2); assert.equal(d.cube.owner, 'b'); assert.equal(d.turn, 'a'); assert.equal(d.phase, 'roll');
  // nothing to do once over
  const o = game.removePlayer(d, 'a');
  assert.equal(game.onDeadline(o, { now: 3 }), o); assert.equal(game.deadline(o), null);
});

test('removePlayer: the other player wins at once', () => {
  const s = setup();
  const r = game.removePlayer(s, 'a', { now: 1 });
  assert.equal(r.phase, 'over'); assert.equal(r.winner, 'b'); assert.equal(r.gone.a, true);
  assert.deepEqual(game.result(r).winners, ['b']);
  assert.equal(game.removePlayer(r, 'b'), r);
  assert.equal(game.removePlayer(s, 'zz'), s);
  assert.equal(game.validate(r, 'b', { type: 'roll' }), 'game-over');
});

test('options are validated', () => {
  assert.throws(() => setup({ match: 7 }), /bad-option-match/);
  assert.throws(() => setup({ cube: 'yes' }), /bad-option-cube/);
  assert.throws(() => setup({ turnTime: 5 }), /bad-option-turnTime/);
  assert.equal(setup({ match: '3' }).options.match, 3);
  assert.throws(() => game.setup({ players: ['a'] }), /bad-players/);
  assert.throws(() => game.setup({ players: ['a', 'a'] }), /bad-players/);
  assert.throws(() => game.setup({ players: ['a', 'b', 'c'] }), /bad-players/);
});

test('hostile input is rejected', () => {
  const s = setup(); // a to move with 3-1
  const bad = [
    null, 5, 'move', [], {}, { type: 'fly' }, { type: 'roll' },
    { type: 'move' }, { type: 'move', from: 7 }, { type: 'move', from: 7, to: 4, x: 1 },
    { type: 'move', from: '7', to: 4 }, { type: 'move', from: 7.5, to: 4 }, { type: 'move', from: -1, to: 4 },
    { type: 'move', from: 24, to: 4 }, { type: 'move', from: 7, to: 'bar' }, { type: 'move', from: 'off', to: 4 },
    { type: 'move', from: 7, to: 2 }, { type: 'move', from: 0, to: 1 }, { type: 'move', from: 'bar', to: 22 },
    { type: 'undo', x: 1 }, { type: 'undo' },
    { type: 'double' }, { type: 'take' }, { type: 'drop' }, { type: 'roll', extra: true },
  ];
  for (const m of bad) assert.ok(game.validate(s, 'a', m), JSON.stringify(m));
  assert.equal(game.validate(s, 'b', { type: 'move', from: 7, to: 4 }), 'not-your-turn');
  assert.equal(game.validate(s, 'zz', { type: 'roll' }), 'not-a-player');
  assert.equal(game.validate(s, 'a', { type: 'move', from: 7, to: 4 }), null);
  assert.throws(() => game.apply(s, 'a', { type: 'move', from: 7, to: 2 }), /illegal-move/);
  const r = position({ points: START.slice() });
  assert.equal(game.validate(r, 'a', { type: 'move', from: 7, to: 4 }), 'roll-first');
});

test('purity: apply and onDeadline never mutate; state is JSON', () => {
  const rng = mulberry32(11);
  let s = deepFreeze(game.setup({ players: P, options: { cube: 'on', match: 3 }, rng }));
  for (let i = 0; i < 300 && s.phase !== 'over'; i++) {
    const copy = JSON.stringify(s);
    let n;
    if (s.phase === 'gameover') n = game.onDeadline(s, { rng, now: i });
    else if (i % 7 === 0) n = game.onDeadline(s, { rng, now: i });
    else {
      const pid = game.actors(s)[0];
      const m = s.phase === 'roll' ? { type: 'roll' } : s.phase === 'double' ? { type: 'take' } : { type: 'move', from: s.legal.at(-1).from, to: s.legal.at(-1).to };
      n = game.apply(s, pid, m, { rng, now: i });
    }
    assert.equal(JSON.stringify(s), copy);
    assert.deepEqual(JSON.parse(JSON.stringify(n)), n);
    assert.equal(sum(n.points, 1) + n.bar[0] + n.off[0], 15);
    assert.equal(sum(n.points, -1) + n.bar[1] + n.off[1], 15);
    s = deepFreeze(n);
  }
});

test('view shape', () => {
  const s = setup({ cube: 'on', match: 3 });
  const v = game.view(s, 'a');
  assert.deepEqual(Object.keys(v).sort(), [
    'away', 'bar', 'canUndo', 'crawford', 'cube', 'deadline', 'dice', 'gameNo', 'gone', 'lastGame', 'lastMove', 'lastRoll',
    'legal', 'match', 'moveSeq', 'off', 'phase', 'pips', 'players', 'points', 'remaining', 'rollSeq', 'score', 'seat',
    'turn', 'turnTime', 'winner',
  ].sort());
  assert.deepEqual(v.seat, { a: 0, b: 1 });
  assert.deepEqual(v.cube, { enabled: true, value: 1, owner: null, offeredBy: null });
  assert.deepEqual(v.pips, [167, 167]);
  assert.deepEqual(game.view(s, null), game.view(s, 'b'));
  assert.ok(v.legal.every((l) => Object.keys(l).join() === 'from,to,die'));
  assert.equal('turnStart' in v || 'timeouts' in v, false);
});

test('bots: always legal at every level, with the cube on, and fast', () => {
  const rng = mulberry32(21);
  let worst = 0;
  for (const level of ['easy', 'medium', 'hard']) {
    for (let g = 0; g < 3; g++) {
      let s = game.setup({ players: P, options: { cube: 'on', match: 3 }, rng });
      let guard = 0;
      while (s.phase !== 'over' && guard++ < 6000) {
        if (s.phase === 'gameover') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
        const pid = game.actors(s)[0];
        const view = game.view(s, pid);
        const c0 = process.cpuUsage();
        const { move, thinkMs } = botMove(view, pid, pid === 'a' ? level : 'hard', rng);
        const cu = process.cpuUsage(c0);
        worst = Math.max(worst, (cu.user + cu.system) / 1000);
        assert.ok(thinkMs >= 500 && thinkMs <= 1400, `thinkMs ${thinkMs}`);
        assert.equal(game.validate(s, pid, move), null, JSON.stringify({ move, phase: s.phase }));
        s = game.apply(s, pid, move, { rng, now: 0 });
      }
      assert.equal(s.phase, 'over');
    }
  }
  assert.ok(worst < 100, `worst bot move ${worst} ms`);
  const s = setup();
  assert.equal(botMove(game.view(s, 'b'), 'b', 'hard').move, null); // not its turn
  assert.equal(botMove(null, 'b', 'hard').move, null);
});

test('hard bot beats random > 90% and beats easy', () => {
  const hard = picker('hard'), rnd = picker('random'), easy = picker('easy');
  assert.ok(match(hard, rnd, 30, 77) > 0.9);
  assert.ok(match(hard, easy, 20, 78) > 0.75);
});

test('policy.json is small and carries its evaluation', () => {
  const file = new URL('./policy.json', import.meta.url);
  assert.ok(fs.statSync(file).size < 60 * 1024);
  const p = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(p.w1.length, p.hidden * 199);
});
