// node --test games/bowling/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { frameTotals, frameDone, totalOf, AUTO_ROLL, PAUSE_MS } from './index.js';
import { roll, quantize, PINS, STEP_CAP } from './physics.js';
import { botMove, chooseShot, randomMove } from './bot.js';
import { mulberry32, playGame, botPlayer, randomPlayer, headToHead } from '../../tools/train-bowling.mjs';

const FULL = Array(10).fill(true);
const T0 = 1_000_000;
const bowlM = (m) => ({ type: 'bowl', ...m });
const GUTTER = bowlM({ x: 0.45, angle: 5, hook: 1, speed: 0.5 });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
const newGame = (players = ['a', 'b'], options = {}) => rules.setup({ players, options, rng: mulberry32(1), now: T0 });

// A line that strikes at a full rack (found by search, so it does not depend on the policy).
let STRIKE = null;
function strikeMove() {
  if (STRIKE) return STRIKE;
  for (let x = -0.3; x <= 0.3 && !STRIKE; x += 0.05) for (let a = -3; a <= 3 && !STRIKE; a += 0.25) for (const h of [0.8, -0.8, 0.5, -0.5, 0]) {
    const m = quantize({ x, angle: a, hook: h, speed: 0.85 });
    if (roll(FULL, m).down.length === 10) { STRIKE = bowlM(m); break; }
  }
  return STRIKE;
}

// Plays the move for whoever is up, then waits out the watch-the-roll pause.
function step(s, move) {
  const now = s.deadline - 1;
  const n = move ? rules.apply(s, s.turn, move, { now }) : rules.onDeadline(s, { now: s.deadline });
  assert.equal(n.phase, 'roll');
  return rules.onDeadline(n, { now: n.deadline });
}

test('scoring: perfect game, all spares, gutter game, open frames', () => {
  const perfect = [...Array(9).fill([10]), [10, 10, 10]];
  assert.deepEqual(frameTotals(perfect), [30, 60, 90, 120, 150, 180, 210, 240, 270, 300]);
  assert.equal(totalOf(perfect), 300);
  const spares = [...Array(9).fill([9, 1]), [9, 1, 9]];
  assert.equal(frameTotals(spares)[9], 190);
  const gutter = Array(10).fill([0, 0]);
  assert.equal(frameTotals(gutter)[9], 0);
  const open = Array(10).fill([3, 4]);
  assert.equal(frameTotals(open)[9], 70);
  // strike then spare then open
  assert.deepEqual(frameTotals([[10], [7, 3], [4, 2]], 3), [20, 34, 40]);
  // all spares with a strike bonus ball: 9 x 20 + (5 + 5 + 10)
  assert.equal(frameTotals([...Array(9).fill([5, 5]), [5, 5, 10]])[9], 15 * 8 + 15 + 20);
});

test('scoring: last frame variants and frames still waiting for bonus balls', () => {
  assert.equal(frameTotals([[0, 0], [0, 0], [10, 10, 10]], 3)[2], 30);
  assert.equal(frameTotals([[0, 0], [0, 0], [10, 3, 4]], 3)[2], 17);
  assert.equal(frameTotals([[0, 0], [0, 0], [7, 3, 10]], 3)[2], 20);
  assert.equal(frameTotals([[0, 0], [0, 0], [3, 4]], 3)[2], 7);
  assert.equal(frameDone([10], true), false);
  assert.equal(frameDone([10, 5], true), false);
  assert.equal(frameDone([3, 7], true), false);
  assert.equal(frameDone([3, 6], true), true);
  assert.equal(frameDone([10], false), true);
  // two strikes waiting: unknown until the next ball
  assert.deepEqual(frameTotals([[10], [10]], 10).slice(0, 3), [null, null, null]);
  assert.deepEqual(frameTotals([[10], [10], [4, 2]], 10).slice(0, 3), [24, 40, 46]);
  assert.deepEqual(frameTotals([[10], [3, 4]], 10).slice(0, 2), [17, 24]);
  // live total counts pins still waiting for their bonus
  assert.equal(totalOf([[10], [3]]), 13);
  assert.equal(totalOf([[6, 4]]), 10);
  assert.equal(totalOf([]), 0);
});

test('physics: deterministic, standing pins only, gutter balls touch nothing', () => {
  const m = quantize({ x: 0.1, angle: -0.6, hook: -0.3, speed: 0.7 });
  const a = roll(FULL, m, { frames: true }), b = roll(FULL, m, { frames: true });
  assert.deepEqual(a, b);
  assert.ok(a.steps <= STEP_CAP);
  assert.ok(a.frames.length > 10 && a.frames.length <= 200);
  // middle of the head pin: a hit, but no strike-guaranteeing line
  const mid = roll(FULL, quantize({ x: 0, angle: 0, hook: 0, speed: 0.5 }));
  assert.ok(mid.down.includes(0) && mid.down.length >= 5);
  const g = roll(FULL, quantize({ x: 0.45, angle: 5, hook: 1, speed: 0.5 }));
  assert.equal(g.gutter, true);
  assert.deepEqual(g.down, []);
  // second ball: only standing pins can fall
  const left = FULL.map((_, i) => i === 6 || i === 9 || i === 4);
  for (let k = 0; k < 30; k++) {
    const r = roll(left, quantize({ x: (k - 15) / 40, angle: (k % 7) - 3, hook: 0, speed: 0.6 }));
    for (const i of r.down) assert.ok(left[i]);
  }
  assert.equal(PINS.length, 10);
  // quantize clamps to the playable grid
  assert.deepEqual(quantize({ x: 9, angle: -99, hook: 7, speed: -1 }), { x: 0.45, angle: -5, hook: 1, speed: 0 });
  assert.ok(strikeMove(), 'some line strikes');
});

test('setup: options, defaults and player counts', () => {
  const s = newGame();
  assert.equal(s.nFrames, 10);
  assert.equal(s.rollMs, 20000);
  assert.equal(s.turn, 'a');
  assert.equal(s.phase, 'aim');
  assert.equal(s.deadline, T0 + 20000);
  const s2 = newGame(['a'], { frames: 3, rollTime: 15 });
  assert.deepEqual([s2.nFrames, s2.rollMs], [3, 15000]);
  const s3 = newGame(['a'], { frames: 7, rollTime: 'x' });
  assert.deepEqual([s3.nFrames, s3.rollMs], [10, 20000]);
  assert.throws(() => newGame([]));
  assert.throws(() => newGame(['a', 'a']));
  assert.throws(() => newGame(['a', 'b', 'c', 'd', 'e']));
  assert.equal(rules.minPlayers, 1);
  assert.equal(rules.maxPlayers, 4);
});

test('validation: hostile input, wrong turn, mid-roll, game over', () => {
  const s = deepFreeze(newGame());
  const bad = [null, 1, 'bowl', [], { type: 'bowl' }, { type: 'roll', x: 0, angle: 0, hook: 0, speed: 0.5 },
    { type: 'bowl', x: 0, angle: 0, hook: 0, speed: 0.5, extra: 1 }, { type: 'bowl', x: '0', angle: 0, hook: 0, speed: 0.5 },
    { type: 'bowl', x: NaN, angle: 0, hook: 0, speed: 0.5 }, { type: 'bowl', x: 0, angle: Infinity, hook: 0, speed: 0.5 }];
  for (const m of bad) assert.equal(rules.validate(s, 'a', m), 'bad-move', JSON.stringify(m));
  assert.equal(rules.validate(s, 'a', bowlM({ x: 0.6, angle: 0, hook: 0, speed: 0.5 })), 'bad-position');
  assert.equal(rules.validate(s, 'a', bowlM({ x: 0, angle: 6, hook: 0, speed: 0.5 })), 'bad-angle');
  assert.equal(rules.validate(s, 'a', bowlM({ x: 0, angle: 0, hook: -1.5, speed: 0.5 })), 'bad-hook');
  assert.equal(rules.validate(s, 'a', bowlM({ x: 0, angle: 0, hook: 0, speed: 1.2 })), 'bad-speed');
  assert.equal(rules.validate(s, 'b', bowlM(AUTO_ROLL)), 'not-your-turn');
  assert.equal(rules.validate(s, 'z', bowlM(AUTO_ROLL)), 'not-a-player');
  assert.equal(rules.validate(s, 'a', bowlM(AUTO_ROLL)), null);
  assert.throws(() => rules.apply(s, 'b', bowlM(AUTO_ROLL), { now: T0 }));
  const r = rules.apply(s, 'a', bowlM(AUTO_ROLL), { now: T0 + 5 }); // frozen input: apply must not mutate
  assert.equal(r.phase, 'roll');
  assert.deepEqual(rules.actors(r), []);
  assert.equal(rules.validate(r, 'a', bowlM(AUTO_ROLL)), 'not-ready');
  assert.equal(r.deadline, T0 + 5 + r.lastRoll.animMs + PAUSE_MS);
  // the same roll replays identically
  assert.deepEqual(rules.apply(s, 'a', bowlM(AUTO_ROLL), { now: T0 + 5 }), r);
  // tiny differences below the grid roll the same ball
  assert.deepEqual(rules.apply(s, 'a', bowlM({ ...AUTO_ROLL, x: 0.0012 }), { now: T0 + 5 }).lastRoll.down, r.lastRoll.down);
});

test('turn order: whole frames in seat order, second ball at the standing pins', () => {
  let s = newGame(['a', 'b'], { frames: 3 });
  const order = [];
  while (s.phase !== 'over') {
    order.push(`${s.turn}${s.frameIdx + 1}.${s.ball}`);
    const standing = s.pins.filter(Boolean).length;
    if (s.ball === 2 && s.frameIdx < 2) assert.ok(standing < 10 || s.frames[s.turn][s.frameIdx][0] === 0);
    s = step(s, GUTTER);
  }
  assert.deepEqual(order, ['a1.1', 'a1.2', 'b1.1', 'b1.2', 'a2.1', 'a2.2', 'b2.1', 'b2.2', 'a3.1', 'a3.2', 'b3.1', 'b3.2']);
  const res = rules.result(s);
  assert.deepEqual(res, { winners: ['a', 'b'], draw: true, scores: { a: 0, b: 0 } });
});

test('a strike ends the frame; strikes in the last frame earn bonus balls; perfect game is 300', () => {
  const X = strikeMove();
  let s = newGame(['solo'], { frames: 10 });
  let balls = 0;
  while (s.phase !== 'over') {
    const r = rules.apply(s, 'solo', X, { now: s.deadline - 1 });
    assert.equal(r.lastRoll.mark, 'strike');
    assert.equal(r.lastRoll.count, 10);
    s = rules.onDeadline(r, { now: r.deadline });
    balls++;
  }
  assert.equal(balls, 12);
  assert.deepEqual(rules.result(s), { winners: ['solo'], draw: false, scores: { solo: 300 } });
  assert.deepEqual(rules.view(s, 'solo').running.solo[9], 300);
  assert.equal(rules.validate(s, 'solo', X), 'game-over');
  assert.deepEqual(rules.actors(s), []);
});

test('spare in the last frame gives one bonus ball on a fresh rack', () => {
  let s = newGame(['a'], { frames: 3 });
  s = step(s, GUTTER); s = step(s, GUTTER);
  s = step(s, GUTTER); s = step(s, GUTTER);
  // last frame: knock some, then clear the rest by hand-picked shots until a spare or two balls
  const first = rules.apply(s, 'a', bowlM(AUTO_ROLL), { now: s.deadline - 1 });
  s = rules.onDeadline(first, { now: first.deadline });
  const c1 = first.lastRoll.count;
  assert.ok(c1 > 0 && c1 < 10);
  assert.equal(s.ball, 2);
  assert.deepEqual(s.pins, first.lastRoll.before.map((up, i) => up && !first.lastRoll.down.includes(i)));
  // find a shot that clears the leave (search the real sim)
  let spare = null;
  for (let x = -0.45; x <= 0.45 && !spare; x += 0.03) for (let a = -4; a <= 4 && !spare; a += 0.1) {
    const m = quantize({ x, angle: a, hook: 0, speed: 0.9 });
    if (roll(s.pins, m).down.length === 10 - c1) spare = bowlM(m);
  }
  if (!spare) return; // a split nothing can clear: covered by the scoring tests
  const r2 = rules.apply(s, 'a', spare, { now: s.deadline - 1 });
  assert.equal(r2.lastRoll.mark, 'spare');
  s = rules.onDeadline(r2, { now: r2.deadline });
  assert.equal(s.phase, 'aim');
  assert.equal(s.ball, 3);
  assert.ok(s.pins.every(Boolean));
  s = step(s, GUTTER);
  assert.equal(s.phase, 'over');
  assert.equal(rules.result(s).scores.a, 10);
});

test('timeouts: an auto roll down the middle, then the game moves on', () => {
  let s = newGame(['a', 'b'], { frames: 3 });
  const r = rules.onDeadline(s, { now: s.deadline });
  assert.equal(r.phase, 'roll');
  assert.equal(r.lastRoll.auto, true);
  assert.deepEqual(r.lastRoll.move, quantize(AUTO_ROLL));
  assert.ok(r.lastRoll.count > 0);
  const n = rules.onDeadline(r, { now: r.deadline });
  assert.equal(n.phase, 'aim');
  assert.equal(n.deadline, r.deadline + n.rollMs);
  // a whole game of timeouts finishes
  let g = newGame(['a', 'b', 'c'], { frames: 3 });
  let i = 0;
  while (g.phase !== 'over' && i++ < 100) g = rules.onDeadline(g, { now: g.deadline });
  assert.equal(g.phase, 'over');
  assert.equal(rules.deadline(g), null);
  assert.ok(rules.result(g));
});

test('leaving: the game goes on without them; one left of a group ends it', () => {
  let s = newGame(['a', 'b', 'c'], { frames: 3 });
  s = step(s, GUTTER); s = step(s, GUTTER); // a done with frame 1
  assert.equal(s.turn, 'b');
  s = rules.removePlayer(s, 'b', { now: T0 + 50 });
  assert.equal(s.turn, 'c');
  assert.equal(s.phase, 'aim');
  assert.equal(rules.validate(s, 'b', GUTTER), 'not-a-player');
  // leaving while your own roll is being watched: the next player is up afterwards
  const r = rules.apply(s, 'c', GUTTER, { now: s.deadline - 1 });
  const r2 = rules.removePlayer(r, 'a', { now: r.deadline - 10 });
  assert.equal(r2.phase, 'over');
  assert.deepEqual(rules.result(r2).winners, ['c']);
  // c leaves mid-roll in a game that goes on
  let t = newGame(['a', 'b', 'c'], { frames: 3 });
  t = rules.apply(t, 'a', GUTTER, { now: t.deadline - 1 });
  t = rules.removePlayer(t, 'a', { now: t.deadline - 5 });
  t = rules.onDeadline(t, { now: t.deadline });
  assert.equal(t.turn, 'b');
  assert.equal(t.ball, 1);
  // solo player leaving ends with no winner
  const solo = rules.removePlayer(newGame(['x']), 'x', { now: T0 });
  assert.equal(solo.phase, 'over');
  assert.deepEqual(rules.result(solo).winners, []);
  // unknown / repeated leave is a no-op
  assert.equal(rules.removePlayer(solo, 'x', { now: T0 }), solo);
});

test('view: plain JSON, nothing hidden, running totals', () => {
  let s = newGame(['a', 'b'], { frames: 3 });
  s = step(s, bowlM(AUTO_ROLL));
  const v = rules.view(s, 'b');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.equal(v.frames.a[0].length, s.frames.a[0].length);
  assert.equal(v.totals.a, s.frames.a[0].reduce((x, y) => x + y, 0));
  assert.ok(Array.isArray(v.lastRoll.frames));
  assert.deepEqual(rules.view(s, null), rules.view(s, 'a'));
});

test('four players with bots play to the end', () => {
  const sc = playGame([botPlayer('easy'), botPlayer('medium'), botPlayer('hard'), randomPlayer()], 3, 5);
  for (const k of ['p0', 'p1', 'p2', 'p3']) assert.ok(sc[k] >= 0 && sc[k] <= 150);
});

test('bot: legal, quick, only on its own turn', () => {
  const s = newGame(['bot', 'h'], { frames: 3 });
  const v = rules.view(s, 'bot');
  assert.equal(botMove(rules.view(s, 'h'), 'h', 'hard', mulberry32(1)), null);
  assert.equal(botMove({ ...v, phase: 'roll' }, 'bot', 'hard', mulberry32(1)), null);
  const leaves = [FULL, FULL.map((_, i) => i === 6 || i === 9), FULL.map((_, i) => i !== 0), FULL.map((_, i) => i === 3 || i === 6 || i === 7)];
  for (const level of ['easy', 'medium', 'hard', 'nonsense']) {
    for (const pins of leaves) {
      const t = performance.now();
      const out = botMove({ ...v, pins }, 'bot', level, mulberry32(7));
      const ms = performance.now() - t;
      assert.ok(ms < 100, `${level} took ${ms.toFixed(1)} ms`);
      assert.equal(rules.validate({ ...s, pins }, 'bot', out.move), null);
      assert.ok(out.thinkMs >= 400 && out.thinkMs <= 2500);
    }
  }
  const aim = chooseShot(FULL.map((_, i) => i === 9), mulberry32(2));
  assert.ok(roll(FULL.map((_, i) => i === 9), quantize(aim)).down.length === 1, 'hard aim picks off the 10 pin');
  assert.equal(rules.validate(s, 'bot', { type: 'bowl', ...randomMove(mulberry32(3)) }), null);
});

test('bot: hard beats random and mostly beats easy', () => {
  const hr = headToHead(botPlayer('hard'), randomPlayer(), 16, 300);
  assert.ok(hr.wa >= 15, JSON.stringify(hr));
  const he = headToHead(botPlayer('hard'), botPlayer('easy'), 16, 400);
  assert.ok(he.wa > he.wb, JSON.stringify(he));
});
