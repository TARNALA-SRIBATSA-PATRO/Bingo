// node --test games/archery/archery.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { shoot, simulate, ringScore, TARGET, SHOT_MS, SHOOTOFF_DISTANCE } from './index.js';
import { botMove } from './bot.js';
import { evaluate, mulberry32 } from '../../tools/train-archery.mjs';
import policy from './policy.json' with { type: 'json' };

const P = ['a', 'b'];
const T0 = 1_000_000;
const ctx = (seed = 1, now = T0) => ({ rng: mulberry32(seed), now });
const newGame = (opts = {}, players = P, seed = 7) => rules.setup({ players, options: opts, rng: mulberry32(seed), now: T0 });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

// Plays the move (or a timeout) for the current shooter, then watches the shot.
function step(s, move, seed) {
  const r = mulberry32(seed);
  const now = s.deadlineAt - 1;
  let n = move ? rules.apply(s, s.shooter, move, { rng: r, now }) : rules.onDeadline(s, { rng: r, now: s.deadlineAt });
  return rules.onDeadline(n, { rng: r, now: n.deadlineAt });
}

function playOut(s, pick, maxSteps = 200) {
  let i = 0;
  while (s.phase !== 'over' && i++ < maxSteps) s = step(s, pick(s), 100 + i);
  return s;
}

test('setup: options, defaults and first turn', () => {
  const s = newGame();
  assert.equal(s.ends, 5);
  assert.equal(s.arrows, 1);
  assert.equal(s.aimMs, 20000);
  assert.equal(s.shootoff, true);
  assert.equal(s.phase, 'aim');
  assert.equal(s.shooter, 'a');
  assert.equal(s.deadlineAt, T0 + 20000);
  assert.ok(s.distance >= 18 && s.distance <= 22);
  const s2 = newGame({ ends: 3, arrows: 2, aimSeconds: 15, shootoff: false, junk: 1 });
  assert.deepEqual([s2.ends, s2.arrows, s2.aimMs, s2.shootoff], [3, 2, 15000, false]);
  const s3 = newGame({ ends: 9, arrows: '2', aimSeconds: 99, shootoff: 'yes' });
  assert.deepEqual([s3.ends, s3.arrows, s3.aimMs, s3.shootoff], [5, 1, 20000, true]);
  assert.throws(() => newGame({}, ['a']));
  assert.throws(() => newGame({}, ['a', 'a']));
  assert.throws(() => newGame({}, ['a', 'b', 'c', 'd', 'e']));
});

test('determinism: same move + same seed = same landing', () => {
  const s = newGame();
  const m = { type: 'shoot', angle: 3.04, power: 0.704 };
  const x = rules.apply(s, 'a', m, ctx(5));
  const y = rules.apply(s, 'a', m, ctx(5));
  assert.deepEqual(x, y);
  assert.equal(x.shots[0].angle, 3);
  assert.equal(x.shots[0].power, 0.7);
  // quantization: tiny differences below 0.05 deg / 0.005 power land identically
  const z = rules.apply(s, 'a', { type: 'shoot', angle: 2.96, power: 0.6951 }, ctx(5));
  assert.deepEqual(z.shots[0], x.shots[0]);
  const w = rules.apply(s, 'a', m, ctx(6));
  assert.notDeepEqual(w.shots[0].hit, x.shots[0].hit);
});

test('scoring rings', () => {
  assert.equal(ringScore(0), 10);
  assert.equal(ringScore(TARGET.ringW - 1e-6), 10);
  assert.equal(ringScore(TARGET.ringW), 9);
  assert.equal(ringScore(TARGET.ringW * 5.5), 5);
  assert.equal(ringScore(TARGET.radius - 1e-6), 1);
  assert.equal(ringScore(TARGET.radius), 0);
  assert.equal(ringScore(5), 0);
  assert.equal(ringScore(NaN), 0);
  // a shot into the ground scores 0 and has no hit point
  const out = shoot(-10, 0.15, { x: 0, y: 0 }, 70, mulberry32(1));
  assert.equal(out.score, 0);
  assert.equal(out.hit, null);
  assert.ok(out.path.length >= 2 && out.path.length <= 24);
  const last = out.path[out.path.length - 1];
  assert.equal(last[1], 0);
});

test('flight path ends where the arrow crossed the target', () => {
  const out = shoot(2, 0.8, { x: 1, y: -1 }, 40, mulberry32(3));
  const last = out.path[out.path.length - 1];
  assert.equal(last[0], 40);
  assert.ok(Math.abs(last[1] - TARGET.y - out.hit.y) < 0.01);
  for (const p of out.path) assert.ok(Number.isFinite(p[0]) && Number.isFinite(p[1]));
});

test('wind effect: downdraft lands lower, updraft higher, headwind lower', () => {
  const calm = simulate(7.5, 0.6, 0, 0, 60);
  const down = simulate(7.5, 0.6, 0, -5, 60);
  const up = simulate(7.5, 0.6, 0, 5, 60);
  const head = simulate(7.5, 0.6, -6, 0, 60);
  const tail = simulate(7.5, 0.6, 6, 0, 60);
  assert.ok(down.y < calm.y - 0.3, `down ${down.y} calm ${calm.y}`);
  assert.ok(up.y > calm.y + 0.3);
  assert.ok(head.y < calm.y && tail.y > calm.y);
  // stronger effect over a longer, slower flight
  const slow = simulate(16, 0.35, 0, -5, 60), slowCalm = simulate(16, 0.35, 0, 0, 60);
  for (const r of [calm, down, up, head, tail, slow, slowCalm]) assert.ok(r.reached);
  assert.ok(slowCalm.y - slow.y > calm.y - down.y);
});

test('turn order, ends, distances grow and totals add up', () => {
  let s = newGame({ ends: 3, arrows: 2 }, ['a', 'b', 'c']);
  const order = [];
  const dists = [];
  let i = 0;
  while (s.phase !== 'over' && !s.shootoffRound) {
    if (!dists.includes(s.distance)) dists.push(s.distance);
    order.push(s.shooter);
    assert.deepEqual(rules.actors(s), [s.shooter]);
    const v = rules.view(s, s.shooter);
    assert.equal(v.end, s.endIdx + 1);
    s = rules.apply(s, s.shooter, { type: 'shoot', angle: 4, power: 0.7 }, ctx(++i, s.deadlineAt - 5));
    assert.equal(s.phase, 'shot');
    assert.deepEqual(rules.actors(s), []);
    assert.equal(rules.deadline(s), s.deadlineAt);
    s = rules.onDeadline(s, ctx(++i, s.deadlineAt));
  }
  // starting shooter rotates every end; each player shoots twice per end
  assert.deepEqual(order.slice(0, 6), ['a', 'b', 'c', 'a', 'b', 'c']);
  assert.deepEqual(order.slice(6, 12), ['b', 'c', 'a', 'b', 'c', 'a']);
  assert.deepEqual(order.slice(12, 18), ['c', 'a', 'b', 'c', 'a', 'b']);
  assert.equal(dists.length, 3);
  assert.ok(dists[0] < dists[1] && dists[1] < dists[2]);
  for (const id of ['a', 'b', 'c']) assert.equal(s.totals[id], s.endScores[id].reduce((x, y) => x + y, 0));
});

test('game ends with the highest total winning', () => {
  const s = playOut(newGame({ ends: 3 }), (st) => (st.shooter === 'a' ? botMove(rules.view(st, 'a'), 'a', 'hard', mulberry32(1)).move : { type: 'shoot', angle: -5, power: 0.2 }));
  assert.equal(s.phase, 'over');
  const r = rules.result(s);
  assert.deepEqual(r.winners, ['a']);
  assert.equal(r.draw, false);
  assert.equal(r.scores.b, 0);
  assert.equal(rules.deadline(s), null);
  assert.deepEqual(rules.actors(s), []);
});

test('tie: draw without shoot-off, closest to centre wins with it', () => {
  const miss = { type: 'shoot', angle: -10, power: 0.15 };
  const off = playOut(newGame({ ends: 3, shootoff: false }), () => miss);
  assert.deepEqual(rules.result(off), { winners: ['a', 'b'], draw: true, scores: { a: 0, b: 0 } });

  let s = newGame({ ends: 3 });
  while (!s.shootoffRound) s = step(s, miss, 3);
  assert.equal(s.distance, SHOOTOFF_DISTANCE);
  assert.equal(s.phase, 'aim');
  assert.deepEqual(rules.view(s, null).shootoff, { round: 1, ids: ['a', 'b'] });
  const totals = { ...s.totals };
  // a aims well, b misses: a wins the shoot-off; totals unchanged
  s = step(s, botMove(rules.view(s, 'a'), 'a', 'hard', mulberry32(2)).move, 4);
  s = step(s, miss, 5);
  assert.equal(s.phase, 'over');
  assert.equal(s.endedBy, 'shootoff');
  assert.deepEqual(rules.result(s).winners, ['a']);
  assert.deepEqual(s.totals, totals);

  // both miss three shoot-offs in a row: a draw
  let t = newGame({ ends: 3 });
  t = playOut(t, () => miss);
  assert.equal(t.shootoffRound, 3);
  assert.equal(rules.result(t).draw, true);
});

test('timeouts: a weak random shot, then the game moves on', () => {
  let s = newGame();
  s = rules.onDeadline(s, ctx(9, s.deadlineAt));
  assert.equal(s.phase, 'shot');
  const shot = s.shots[0];
  assert.equal(shot.auto, true);
  assert.equal(shot.id, 'a');
  assert.ok(shot.power >= 0.3 && shot.power <= 0.7);
  s = rules.onDeadline(s, ctx(9, s.deadlineAt));
  assert.equal(s.shooter, 'b');
  assert.equal(s.phase, 'aim');
  // a game of nothing but timeouts still finishes
  const end = playOut(newGame({ ends: 3 }), () => null);
  assert.equal(end.phase, 'over');
  assert.ok(rules.result(end));
});

test('hostile input is rejected', () => {
  const s = newGame();
  const bad = [
    null, undefined, 5, 'shoot', [], {},
    { type: 'shoot' },
    { type: 'shoot', angle: 5 },
    { type: 'fire', angle: 5, power: 0.5 },
    { type: 'shoot', angle: 5, power: 0.5, extra: 1 },
  ];
  for (const m of bad) assert.equal(rules.validate(s, 'a', m), 'bad-move', JSON.stringify(m));
  const angles = [NaN, Infinity, -Infinity, '5', null, 1e9, -11, 61, true, {}];
  for (const a of angles) assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: a, power: 0.5 }), 'bad-angle', String(a));
  const powers = [NaN, Infinity, '0.5', null, 2, 0, -1, 0.14, 1e308];
  for (const p of powers) assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: 5, power: p }), 'bad-power', String(p));
  assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: 60, power: 1 }), null);
  assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: -10, power: 0.15 }), null);
  assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: 60.04, power: 1.004 }), null);
  assert.equal(rules.validate(s, 'b', { type: 'shoot', angle: 5, power: 0.5 }), 'not-your-turn');
  assert.equal(rules.validate(s, 'zed', { type: 'shoot', angle: 5, power: 0.5 }), 'not-a-player');
  assert.equal(rules.validate(s, '__proto__', { type: 'shoot', angle: 5, power: 0.5 }), 'not-a-player');
  const shot = rules.apply(s, 'a', { type: 'shoot', angle: 5, power: 0.5 }, ctx());
  assert.equal(rules.validate(shot, 'a', { type: 'shoot', angle: 5, power: 0.5 }), 'not-aiming');
  assert.equal(rules.validate(shot, 'b', { type: 'shoot', angle: 5, power: 0.5 }), 'not-aiming');
  const over = playOut(newGame({ ends: 3 }), () => null);
  assert.equal(rules.validate(over, over.players[0], { type: 'shoot', angle: 5, power: 0.5 }), 'game-over');
});

test('removePlayer: skip them, last one wins', () => {
  let s = newGame({}, ['a', 'b', 'c']);
  s = rules.removePlayer(s, 'a', ctx());
  assert.equal(s.active.a, false);
  assert.equal(s.shooter, 'b');
  assert.equal(s.phase, 'aim');
  assert.equal(rules.validate(s, 'a', { type: 'shoot', angle: 5, power: 0.5 }), 'not-a-player');
  // a never shoots again
  let i = 0;
  while (s.phase !== 'over' && i++ < 100) {
    assert.notEqual(s.shooter, 'a');
    s = step(s, { type: 'shoot', angle: 4, power: 0.6 }, i);
  }
  assert.ok(!rules.result(s).winners.includes('a'));

  let t = newGame({}, ['a', 'b', 'c']);
  t = rules.removePlayer(t, 'c', ctx()); // not their turn: game continues
  assert.equal(t.shooter, 'a');
  t = rules.removePlayer(t, 'a', ctx());
  assert.equal(t.phase, 'over');
  assert.deepEqual(rules.result(t), { winners: ['b'], draw: false, scores: { a: 0, b: 0, c: 0 } });
  assert.equal(rules.removePlayer(t, 'b', ctx()), t);
  assert.equal(rules.removePlayer(newGame(), 'nobody', ctx()).phase, 'aim');

  // during the shot phase: the arrow stays, the turn still moves on later
  let u = newGame({}, ['a', 'b', 'c']);
  u = rules.apply(u, 'a', { type: 'shoot', angle: 4, power: 0.6 }, ctx());
  u = rules.removePlayer(u, 'b', ctx());
  assert.equal(u.phase, 'shot');
  u = rules.onDeadline(u, ctx(2, u.deadlineAt));
  assert.equal(u.shooter, 'c');
});

test('purity: no mutation, JSON round-trip, view is plain', () => {
  let s = deepFreeze(newGame({ arrows: 2 }, ['a', 'b', 'c', 'd']));
  for (let i = 0; i < 30 && s.phase !== 'over'; i++) {
    const snap = JSON.stringify(s);
    const n = i % 3 === 0
      ? rules.onDeadline(s, ctx(i, s.deadlineAt))
      : s.phase === 'aim' ? rules.apply(s, s.shooter, { type: 'shoot', angle: 3 + i % 5, power: 0.5 + (i % 4) / 10 }, ctx(i)) : rules.onDeadline(s, ctx(i, s.deadlineAt));
    assert.equal(JSON.stringify(s), snap);
    assert.deepEqual(JSON.parse(JSON.stringify(n)), n);
    const v = rules.view(n, 'a');
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
    s = deepFreeze(n);
  }
  const removed = rules.removePlayer(s, 'b', ctx());
  assert.deepEqual(JSON.parse(JSON.stringify(removed)), removed);
});

test('view shape', () => {
  let s = newGame();
  s = rules.apply(s, 'a', { type: 'shoot', angle: 3, power: 0.7 }, ctx(1, T0 + 100));
  const v = rules.view(s, 'b');
  assert.deepEqual(Object.keys(v).sort(), ['active', 'aimMs', 'arrowsPerEnd', 'deadline', 'distance', 'draw', 'end', 'endScores', 'endedBy', 'ends', 'geo', 'guide', 'phase', 'players', 'queue', 'shooter', 'shootoff', 'shootoffOn', 'shots', 'totals', 'wind', 'winners'].sort());
  assert.equal(v.deadline, T0 + 100 + SHOT_MS);
  assert.equal(v.shots.length, 1);
  const sh = v.shots[0];
  assert.deepEqual(Object.keys(sh).sort(), ['angle', 'auto', 'distance', 'hit', 'id', 'n', 'path', 'power', 'score', 'wind'].sort());
  assert.ok(sh.path.length <= 24);
  assert.deepEqual(Object.keys(v.wind).sort(), ['dir', 'speed', 'x', 'y']);
  assert.ok(JSON.stringify(v).length < 4000);
  // mutating the view does not touch state
  v.shots[0].path[0][0] = 999;
  v.totals.a = 99;
  assert.notEqual(s.shots[0].path[0][0], 999);
  assert.notEqual(s.totals.a, 99);
});

test('bot: only moves on its turn, valid moves, human think time', () => {
  const s = newGame();
  assert.equal(botMove(rules.view(s, 'b'), 'b', 'hard', mulberry32(1)), null);
  assert.equal(botMove(null, 'a', 'hard', mulberry32(1)), null);
  for (const lvl of ['easy', 'medium', 'hard', 'weird']) {
    const r = botMove(rules.view(s, 'a'), 'a', lvl, mulberry32(3));
    assert.equal(rules.validate(s, 'a', r.move), null);
    assert.ok(r.thinkMs >= 1200 && r.thinkMs <= 2500);
  }
});

test('bot averages per arrow: hard >= 8.0, medium ~6.5, easy ~4.5', () => {
  const easy = evaluate(policy, 'easy', 2000, 31);
  const medium = evaluate(policy, 'medium', 2000, 31);
  const hard = evaluate(policy, 'hard', 2000, 31);
  const raw = evaluate({ theta: policy.theta, noise: {} }, 'hard', 2000, 31);
  console.log(`archery bot averages: easy ${easy.toFixed(2)} medium ${medium.toFixed(2)} hard ${hard.toFixed(2)} raw-policy ${raw.toFixed(2)}`);
  assert.ok(hard >= 8.0, `hard ${hard}`);
  assert.ok(Math.abs(medium - 6.5) < 0.5, `medium ${medium}`);
  assert.ok(Math.abs(easy - 4.5) < 0.5, `easy ${easy}`);
  assert.ok(hard > medium && medium > easy);
  // the learned policy beats the drag-free textbook aim it starts from
  const base = evaluate({ theta: [0.6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], noise: {} }, 'hard', 2000, 31);
  assert.ok(raw > base + 2, `raw ${raw} base ${base}`);
  // and in real games hard beats easy
  let wins = 0;
  for (let g = 0; g < 20; g++) {
    const r = mulberry32(g + 50);
    const end = playOut(newGame({ ends: 5 }, ['h', 'e'], g), (st) => botMove(rules.view(st, st.shooter), st.shooter, st.shooter === 'h' ? 'hard' : 'easy', r).move);
    if (rules.result(end).winners.length === 1 && rules.result(end).winners[0] === 'h') wins++;
  }
  assert.ok(wins >= 17, `hard won ${wins}/20`);
});

test('policy.json is small', async () => {
  const fs = await import('node:fs');
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60_000);
});

test('aim guide option: default short, long and off accepted, junk falls back', () => {
  const mk = (guide) => rules.setup({ players: ['a', 'b'], options: { guide }, rng: () => 0.4, now: 0 });
  assert.equal(rules.view(mk(undefined), 'a').guide, 'short');
  assert.equal(rules.view(mk('long'), 'a').guide, 'long');
  assert.equal(rules.view(mk('off'), 'a').guide, 'off');
  assert.equal(rules.view(mk('huge'), 'a').guide, 'short');
});
