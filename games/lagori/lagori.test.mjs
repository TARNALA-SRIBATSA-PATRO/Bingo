// node --test games/lagori/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, {
  simulate, knockCount, throwOrigin, spotError, STACK, W, D, BALL_R, PLAYER_R, OBSTACLES, STONES, END_MS,
} from './index.js';
import { botMove } from './bot.js';
import { mulberry32 } from '../../tools/train-lagori.mjs';

const T0 = 1_000_000;
const P2 = ['a', 'b'];
const P4 = ['a', 'b', 'c', 'd'];
const newGame = (opts = {}, players = P2) => rules.setup({ players, options: opts, rng: mulberry32(1), now: T0 });
const ctx = (seed = 1, now = T0 + 10) => ({ rng: mulberry32(seed), now });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

// Straight at the stack from the middle of the line, hard: always a knock with no shake.
const STRAIGHT = { type: 'throw', angle: 0, power: 0.8 };

function knocked(players = P2) {
  let s = newGame({}, players);
  for (let seed = 1; seed < 50; seed++) {
    const n = rules.apply(s, s.actor, STRAIGHT, ctx(seed));
    if (n.after === 'place') return rules.onDeadline(n, ctx(seed, n.deadlineAt));
  }
  throw new Error('no knock');
}

test('setup: teams by seat, options clamped, attackers knock first', () => {
  const s = newGame();
  assert.equal(s.phase, 'knock');
  assert.equal(s.attack, 0);
  assert.equal(s.actor, 'a');
  assert.deepEqual(s.team, { a: 0, b: 1 });
  assert.equal(s.rounds, 4);
  const s4 = newGame({ rounds: 6, throwSeconds: 10, moveSeconds: 12 }, P4);
  assert.deepEqual(s4.team, { a: 0, b: 1, c: 0, d: 1 });
  assert.deepEqual([s4.rounds, s4.throwMs, s4.moveMs], [6, 10000, 12000]);
  const bad = newGame({ rounds: 99, throwSeconds: '5', moveSeconds: -1 });
  assert.deepEqual([bad.rounds, bad.throwMs, bad.moveMs], [4, 15000, 8000]);
  assert.throws(() => newGame({}, ['a']));
  assert.throws(() => newGame({}, ['a', 'a']));
  assert.throws(() => newGame({}, ['a', 'b', 'c', 'd', 'e']));
  assert.equal(newGame({}, ['a', 'b', 'c']).players.length, 3);
});

test('validate: turn, phase and hostile input', () => {
  const s = newGame();
  assert.equal(rules.validate(s, 'b', STRAIGHT), 'not-your-turn');
  assert.equal(rules.validate(s, 'z', STRAIGHT), 'not-a-player');
  assert.equal(rules.validate(s, 'a', null), 'bad-move');
  assert.equal(rules.validate(s, 'a', [1]), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 0 }), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 0, power: 0.5, x: 1 }), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 'x', power: 0.5 }), 'bad-angle');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: NaN, power: 0.5 }), 'bad-angle');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 90, power: 0.5 }), 'bad-angle');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 0, power: 2 }), 'bad-power');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 0, power: Infinity }), 'bad-power');
  assert.equal(rules.validate(s, 'a', { type: 'place', x: 6, y: 5 }), 'wrong-move');
  assert.equal(rules.validate(s, 'a', { type: 'hack' }), 'bad-move');
  assert.equal(rules.validate(s, 'a', STRAIGHT), null);
});

test('determinism: same input and seed give the same throw, apply never mutates', () => {
  const s = deepFreeze(newGame());
  const x = rules.apply(s, 'a', STRAIGHT, ctx(5));
  const y = rules.apply(s, 'a', STRAIGHT, ctx(5));
  assert.deepEqual(x, y);
  const r1 = simulate(6, 13.5, 3.3, 12, { stack: true, knock: true, players: [{ id: 'p', x: 7, y: 4 }] });
  const r2 = simulate(6, 13.5, 3.3, 12, { stack: true, knock: true, players: [{ id: 'p', x: 7, y: 4 }] });
  assert.deepEqual(r1, r2);
});

test('physics: no tunnelling over 1000 random throws', () => {
  const r = mulberry32(42);
  const thin = { id: 'p', x: 0, y: 0 };
  for (let i = 0; i < 1000; i++) {
    const x0 = 0.5 + r() * (W - 1), y0 = 0.5 + r() * (D - 1);
    const ang = -180 + r() * 360;
    const v = 4 + r() * 14;
    thin.x = 0.6 + r() * (W - 1.2); thin.y = 0.6 + r() * (D - 1.2);
    if (Math.hypot(thin.x - x0, thin.y - y0) < 1) continue;
    if (OBSTACLES.some(o => Math.hypot(x0 - o.x, y0 - o.y) < o.r + BALL_R + 0.05) || Math.hypot(x0 - STACK.x, y0 - STACK.y) < STACK.r + BALL_R + 0.05) continue;
    if (OBSTACLES.some(o => Math.hypot(thin.x - o.x, thin.y - o.y) < o.r + PLAYER_R)) continue;
    const out = simulate(x0, y0, ang, v, { stack: true, knock: false, players: [thin] });
    // the ball never leaves the court and never ends inside a solid
    const pts = [...out.path, [out.rest.x, out.rest.y]];
    for (const [px, py] of pts) {
      assert.ok(px >= BALL_R - 1e-6 && px <= W - BALL_R + 1e-6 && py >= BALL_R - 1e-6 && py <= D - BALL_R + 1e-6, `left court at ${px},${py}`);
      for (const o of OBSTACLES) assert.ok(Math.hypot(px - o.x, py - o.y) >= o.r + BALL_R - 0.02, `inside ${o.id}`);
      assert.ok(Math.hypot(px - STACK.x, py - STACK.y) >= STACK.r + BALL_R - 0.02, 'inside stack');
    }
    // a straight shot that geometrically passes through the target before anything else must hit
    // (checked by a fine brute-force march of the first straight segment)
    const [ux, uy] = [Math.sin(ang * Math.PI / 180), -Math.cos(ang * Math.PI / 180)];
    const first = out.events[0];
    const travel = first ? Math.hypot(first.x - x0, first.y - y0) : Math.hypot(out.rest.x - x0, out.rest.y - y0);
    for (let s = 0; s < travel - 0.01; s += 0.005) {
      if (Math.hypot(x0 + ux * s - thin.x, y0 + uy * s - thin.y) < PLAYER_R + BALL_R - 0.01) {
        assert.ok(first && (first.id === 'p'), `tunnelled through the target on throw ${i}`);
        break;
      }
    }
  }
});

test('knock count grows with speed and squareness', () => {
  assert.equal(knockCount(1, 0), 1);
  assert.equal(knockCount(20, 0), STONES);
  assert.ok(knockCount(8, 0) > knockCount(8, 1));
});

test('knock -> rebuild: place scores, hits score, lagori ends the round', () => {
  let s = knocked();
  assert.equal(s.phase, 'place');
  assert.equal(s.actor, 'a');
  const k = s.toPlace;
  assert.ok(k >= 1 && k <= 7);
  assert.equal(s.standing, STONES - k);
  // illegal spots
  assert.equal(rules.validate(s, 'a', { type: 'place', x: STACK.x, y: STACK.y }), 'bad-spot');
  assert.equal(rules.validate(s, 'a', { type: 'place', x: 0, y: 0 }), 'bad-spot');
  assert.equal(rules.validate(s, 'a', { type: 'place', x: STACK.x + 6, y: STACK.y }), 'bad-spot');
  assert.equal(rules.validate(s, 'a', { type: 'throw', angle: 0, power: 0.5 }), 'wrong-move');
  // play the rebuild with throws that never move (the minimum power, away from the rebuilder)
  let guard = 0;
  while (s.phase !== 'watch' || s.after !== 'round') {
    if (guard++ > 40) throw new Error('loop');
    if (s.phase === 'place') {
      const o = throwOrigin(s.ball);
      // the far side of the stack from the ball
      const dx = STACK.x - o.x, dy = STACK.y - o.y, d = Math.hypot(dx, dy) || 1;
      let spot = null;
      for (const r of [2, 2.5, 3, 1.6, 4]) for (const off of [0, 0.6, -0.6, 1.2, -1.2]) {
        const x = Math.round((STACK.x + (dx / d) * r + (-dy / d) * off) * 100) / 100;
        const y = Math.round((STACK.y + (dy / d) * r + (dx / d) * off) * 100) / 100;
        if (!spot && !spotError(x, y, o, [])) spot = { x, y };
      }
      assert.ok(spot, 'a legal spot exists');
      s = rules.apply(s, 'a', { type: 'place', ...spot }, ctx(guard));
    } else if (s.phase === 'hit') {
      assert.equal(s.actor, 'b');
      const o = throwOrigin(s.ball);
      const away = (Math.atan2(o.x - STACK.x, STACK.y - o.y) * 180) / Math.PI; // straight away from the stack
      s = rules.apply(s, 'b', { type: 'throw', angle: Math.round(away), power: 0.15 }, ctx(guard));
    } else if (s.phase === 'watch') {
      s = rules.onDeadline(s, ctx(guard, s.deadlineAt));
    }
  }
  if (s.roundEnd === 'lagori') assert.equal(s.scores[0], k + 2);
  else assert.equal(s.roundEnd, 'hit');
  s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  assert.equal(s.phase, 'knock');
  assert.equal(s.attack, 1);
  assert.equal(s.actor, 'b');
});

test('a throw that reaches a rebuilder fast is a hit worth 2', () => {
  let s = knocked();
  const o = throwOrigin(s.ball);
  // hide in the open straight toward the ball side, then throw straight at that spot
  let spot = null;
  for (let r = 1.3; r < 5 && !spot; r += 0.2) {
    const dx = o.x - STACK.x, dy = o.y - STACK.y, d = Math.hypot(dx, dy);
    const x = Math.round((STACK.x + (dx / d) * r) * 100) / 100, y = Math.round((STACK.y + (dy / d) * r) * 100) / 100;
    if (!spotError(x, y, o, []) && Math.hypot(x - o.x, y - o.y) > 1.5) spot = { x, y };
  }
  const before = s.scores[1];
  s = rules.apply(s, 'a', { type: 'place', ...spot }, ctx(3));
  const ang = (Math.atan2(spot.x - o.x, o.y - spot.y) * 180) / Math.PI;
  let hits = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const n = rules.apply(s, 'b', { type: 'throw', angle: Math.round(ang * 10) / 10, power: 0.4 }, ctx(seed));
    if (n.roundEnd === 'hit') { hits++; assert.equal(n.scores[1], before + 2); assert.equal(n.lastThrow.hitId, 'a'); }
  }
  assert.ok(hits >= 8, `hit ${hits}/20 point-blank throws`);
});

test('missing the stack three times gives the defenders 1', () => {
  let s = newGame();
  for (let i = 0; i < 3; i++) {
    s = rules.apply(s, s.actor, { type: 'throw', angle: -60, power: 0.15 }, ctx(i + 1));
    assert.equal(s.lastThrow.k, 0);
    if (i < 2) { assert.equal(s.after, 'knock'); s = rules.onDeadline(s, ctx(1, s.deadlineAt)); }
  }
  assert.equal(s.roundEnd, 'standing');
  assert.deepEqual(s.scores, [0, 1]);
});

test('timeouts: auto throw, auto hide; the game always ends', () => {
  for (const players of [P2, ['a', 'b', 'c'], P4]) {
    let s = newGame({ rounds: 2 }, players);
    let guard = 0;
    while (s.phase !== 'over') {
      assert.ok(guard++ < 500, 'game ends');
      s = rules.onDeadline(s, ctx(guard, rules.deadline(s)));
    }
    const r = rules.result(s);
    assert.ok(r);
    assert.equal(Object.keys(r.scores).length, players.length);
    if (!r.draw) assert.ok(r.winners.length >= 1);
  }
});

test('2v2 rotates throwers and rebuilders within a team', () => {
  let s = newGame({}, P4);
  assert.equal(s.actor, 'a');
  s = rules.apply(s, 'a', { type: 'throw', angle: -60, power: 0.15 }, ctx(1));
  s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  assert.equal(s.actor, 'c');
});

test('leaving: the game goes on with the team, ends when a team is empty', () => {
  let s = newGame({}, P4);
  s = rules.removePlayer(s, 'a', { rng: mulberry32(1), now: T0 + 5 });
  assert.equal(s.actor, 'c');
  assert.equal(s.phase, 'knock');
  assert.deepEqual(s.pos.c, { x: 6, y: 13.5 });
  s = rules.removePlayer(s, 'c', { rng: mulberry32(1), now: T0 + 6 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s).winners, ['b', 'd']);
  const s2 = rules.removePlayer(newGame(), 'b', { rng: mulberry32(1), now: T0 });
  assert.deepEqual(rules.result(s2).winners, ['a']);
  assert.equal(rules.validate(s2, 'a', STRAIGHT), 'game-over');
});

test('view: plain JSON, nothing secret, deadline exposed', () => {
  const s = knocked();
  const v = rules.view(s, 'a');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.deepEqual(rules.view(s, 'b'), v);
  assert.deepEqual(rules.view(s, null), v);
  assert.equal(v.deadline, s.deadlineAt);
  assert.ok(v.origin);
  assert.equal(v.geo.W, W);
});

test('bots: legal moves in every phase, under 100 ms', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    let s = newGame({ rounds: 2 }, P4);
    let guard = 0;
    let worst = 0;
    while (s.phase !== 'over' && guard++ < 400) {
      const [actor] = rules.actors(s);
      if (!actor) { s = rules.onDeadline(s, ctx(guard, s.deadlineAt)); continue; }
      const t = performance.now();
      const out = botMove(rules.view(s, actor), actor, level, mulberry32(guard));
      worst = Math.max(worst, performance.now() - t);
      assert.equal(rules.validate(s, actor, out.move), null, `${level} ${s.phase} ${JSON.stringify(out.move)}`);
      assert.ok(out.thinkMs >= 400 && out.thinkMs <= 2500);
      s = rules.apply(s, actor, out.move, ctx(guard));
    }
    assert.equal(s.phase, 'over');
    assert.ok(worst < 100, `${level} worst ${worst.toFixed(1)} ms`);
  }
  assert.equal(botMove(rules.view(newGame(), 'b'), 'b', 'hard', mulberry32(1)), null);
});

test('round result pause is at least END_MS', () => {
  let s = newGame();
  for (let i = 0; i < 3; i++) {
    s = rules.apply(s, s.actor, { type: 'throw', angle: -60, power: 0.15 }, ctx(i + 1, T0 + i));
    if (i < 2) s = rules.onDeadline(s, ctx(1, s.deadlineAt));
  }
  assert.ok(s.deadlineAt - (T0 + 2) >= END_MS);
});
