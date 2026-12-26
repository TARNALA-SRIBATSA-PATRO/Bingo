// node --test games/penalty/
import test from 'node:test';
import assert from 'node:assert/strict';
import rules, { decided, RESULT_MS_EXTRA } from './index.js';
import { resolveKick, judge, flight, solveAim, keeperAt, ZONES, GOAL_HALF, GOAL_H } from './physics.js';
import { botMove } from './bot.js';
import { playMatches, mulberry32 } from '../../tools/train-penalty.mjs';

const T0 = 1_000_000;
const P = ['a', 'b'];
const ctx = (seed = 1, now = T0) => ({ rng: mulberry32(seed), now });
const newGame = (opts = {}, players = P) => rules.setup({ players, options: opts, rng: mulberry32(3), now: T0 });
const kick = (x, y, power = 0.7, curve = 0) => ({ type: 'kick', x, y, curve, power });
const dive = (zone) => ({ type: 'dive', zone });

// One complete kick: both choose (kick first), then the result is watched.
function both(s, k, z, seed = 5) {
  s = rules.apply(s, s.kicker, k, ctx(seed));
  s = rules.apply(s, s.keeper, dive(z), ctx(seed));
  assert.equal(s.phase, 'result');
  return rules.onDeadline(s, ctx(seed, s.deadlineAt));
}

// A state with a given kick history, for checking how the match is decided.
function withKicks(list, perSide = 5) {
  const s = newGame({ kicks: perSide });
  const kicks = list.map((g, i) => ({ by: P[i % 2], outcome: g ? 'goal' : 'saved', cross: { x: 0, y: 1, t: 0.5 }, zone: 0, power: 0.7 }));
  return { ...s, kicks };
}

test('setup: options, defaults, clamping and first kick', () => {
  const s = newGame();
  assert.equal(s.perSide, 5);
  assert.equal(s.kickMs, 15000);
  assert.equal(s.phase, 'choose');
  assert.equal(s.kicker, 'a');
  assert.equal(s.keeper, 'b');
  assert.equal(s.deadlineAt, T0 + 15000);
  assert.deepEqual(rules.actors(s).sort(), ['a', 'b']);
  const s2 = newGame({ kicks: 3, kickSeconds: 10 });
  assert.deepEqual([s2.perSide, s2.kickMs], [3, 10000]);
  const s3 = newGame({ kicks: 99, kickSeconds: '1e9', junk: true });
  assert.deepEqual([s3.perSide, s3.kickMs], [5, 15000]);
  assert.throws(() => newGame({}, ['a']));
  assert.throws(() => newGame({}, ['a', 'a']));
  assert.throws(() => newGame({}, ['a', 'b', 'c']));
});

test('validate: every malformed or out-of-turn move is refused', () => {
  const s = newGame();
  assert.equal(rules.validate(s, 'zz', kick(0, 1)), 'not-a-player');
  assert.equal(rules.validate(s, 'b', kick(0, 1)), 'not-kicker');
  assert.equal(rules.validate(s, 'a', dive(1)), 'not-keeper');
  assert.equal(rules.validate(s, 'a', null), 'bad-move');
  assert.equal(rules.validate(s, 'a', [1]), 'bad-move');
  assert.equal(rules.validate(s, 'a', { type: 'kick', x: 0, y: 1, power: 0.5 }), 'bad-move');
  assert.equal(rules.validate(s, 'a', { ...kick(0, 1), extra: 1 }), 'bad-move');
  assert.equal(rules.validate(s, 'a', kick('0', 1)), 'bad-move');
  assert.equal(rules.validate(s, 'a', kick(NaN, 1)), 'bad-move');
  assert.equal(rules.validate(s, 'a', kick(9, 1)), 'bad-aim');
  assert.equal(rules.validate(s, 'a', kick(0, -1)), 'bad-aim');
  assert.equal(rules.validate(s, 'a', kick(0, 1, 2)), 'bad-power');
  assert.equal(rules.validate(s, 'a', kick(0, 1, 0.5, 3)), 'bad-curve');
  assert.equal(rules.validate(s, 'a', { type: 'lob' }), 'bad-move');
  assert.equal(rules.validate(s, 'b', dive(6)), 'bad-zone');
  assert.equal(rules.validate(s, 'b', dive(-1)), 'bad-zone');
  assert.equal(rules.validate(s, 'b', dive(1.5)), 'bad-zone');
  assert.equal(rules.validate(s, 'b', { type: 'dive', zone: 1, x: 1 }), 'bad-zone');
  assert.equal(rules.validate(s, 'a', kick(1, 1)), null);
  assert.equal(rules.validate(s, 'b', dive(2)), null);
  const s1 = rules.apply(s, 'a', kick(1, 1), ctx());
  assert.equal(rules.validate(s1, 'a', kick(1, 1)), 'already-chosen');
  assert.deepEqual(rules.actors(s1), ['b']);
  const s2 = rules.apply(s1, 'b', dive(0), ctx());
  assert.equal(rules.validate(s2, 'b', dive(0)), 'not-now');
  assert.deepEqual(rules.actors(s2), []);
});

test('hidden choices: neither side nor a spectator sees the other pending choice', () => {
  const s = newGame();
  const k = kick(-2.87, 1.93, 0.83, 0.41);
  const s1 = rules.apply(s, 'a', k, ctx());
  const keeperView = rules.view(s1, 'b');
  const specView = rules.view(s1, null);
  for (const v of [keeperView, specView]) {
    assert.equal(v.mine, null);
    assert.deepEqual(v.chosen, { kick: true, dive: false });
    const txt = JSON.stringify(v);
    for (const n of ['-2.87', '1.93', '0.83', '0.41']) assert.ok(!txt.includes(n), `leaked ${n}`);
  }
  // the kicker gets their own choice back
  assert.deepEqual(rules.view(s1, 'a').mine, { kick: { x: -2.87, y: 1.93, curve: 0.41, power: 0.83 } });

  const s2 = rules.apply(s, 'b', dive(5), ctx());
  for (const id of ['a', null]) {
    const v = rules.view(s2, id);
    assert.equal(v.mine, null);
    assert.deepEqual(v.chosen, { kick: false, dive: true });
    assert.equal(v.lastKick, null);
    assert.ok(!JSON.stringify(v).includes('"zone"'));
  }
  assert.deepEqual(rules.view(s2, 'b').mine, { dive: { zone: 5 } });
  // once both have chosen the kick plays and both choices are shown
  const s3 = rules.apply(s2, 'a', k, ctx());
  const v3 = rules.view(s3, 'a');
  assert.equal(v3.lastKick.zone, 5);
  assert.deepEqual(v3.lastKick.aim, { x: -2.87, y: 1.93 });
});

test('the order of the two choices does not change the kick', () => {
  const s = newGame();
  const k = kick(2.4, 0.6, 0.75, -0.3);
  const x = rules.apply(rules.apply(s, 'a', k, ctx(9)), 'b', dive(3), ctx(9));
  const y = rules.apply(rules.apply(s, 'b', dive(3), ctx(9)), 'a', k, ctx(9));
  assert.deepEqual(x.lastKick, y.lastKick);
});

test('determinism: same choices and seed = same kick, frames and outcome', () => {
  const s = newGame();
  const a = both(s, kick(2.6, 0.5, 0.8, 0.3), 1, 11);
  const b = both(s, kick(2.6, 0.5, 0.8, 0.3), 1, 11);
  assert.deepEqual(a, b);
  const c = rules.apply(rules.apply(s, 'a', kick(2.6, 0.5, 0.8, 0.3), ctx(12)), 'b', dive(1), ctx(12));
  assert.notDeepEqual(c.lastKick.cross, a.lastKick.cross);
  // quantization: tiny differences in the move land the same
  const d = rules.apply(rules.apply(s, 'a', kick(2.6012, 0.4991, 0.8003, 0.2999), ctx(11)), 'b', dive(1), ctx(11));
  const e = rules.apply(rules.apply(s, 'a', kick(2.6, 0.5, 0.8, 0.3), ctx(11)), 'b', dive(1), ctx(11));
  assert.deepEqual(d.lastKick, e.lastKick);
  const pure = resolveKick({ x: 1, y: 1 }, 0.6, 0.2, 2, { dir: 0.1, lift: -0.1 });
  assert.deepEqual(pure, resolveKick({ x: 1, y: 1 }, 0.6, 0.2, 2, { dir: 0.1, lift: -0.1 }));
});

test('physics: aim solver, curve, keeper and outcomes', () => {
  const sol = solveAim(2, 1.5, 0.7);
  const f = flight(sol.dir, sol.lift, 0.7, 0);
  assert.ok(Math.abs(f.x - 2) < 0.01 && Math.abs(f.y - 1.5) < 0.01, JSON.stringify(f));
  // curl bends the ball to the side it is curled
  const r = flight(sol.dir, sol.lift, 0.7, 1), l = flight(sol.dir, sol.lift, 0.7, -1);
  assert.ok(r.x > f.x + 0.2 && l.x < f.x - 0.2);
  // keeper starts upright in the middle, ends at the zone
  assert.equal(keeperAt(0, 0).x, 0);
  assert.equal(keeperAt(5, 5).x, ZONES[5].x);
  const corner = { x: GOAL_HALF - 0.4, y: GOAL_H - 0.4, t: 0.5 };
  assert.equal(judge(corner, 3, 0), 'goal');           // keeper went the other way
  assert.equal(judge(corner, 2, 0), 'saved');          // keeper went the right way
  assert.equal(judge({ x: 0, y: 0.9, t: 0.5 }, 4, 0), 'saved');
  assert.equal(judge({ x: 0, y: 0.9, t: 0.5 }, 0, 0), 'goal');
  assert.equal(judge({ x: GOAL_HALF + 1, y: 1, t: 0.5 }, 4, 0), 'wide');
  assert.equal(judge({ x: 0.5, y: GOAL_H + 1, t: 0.5 }, 4, 0), 'over');
  assert.equal(judge({ x: GOAL_HALF, y: 1, t: 0.5 }, 3, 0), 'post');
  // frames: ball from the spot to the line and beyond, keeper path the same length
  const k = resolveKick({ x: 2, y: 1 }, 0.7, 0, 3, { dir: 0, lift: 0 });
  assert.equal(k.outcome, 'goal');
  assert.equal(k.ball.length, k.keeper.length);
  assert.equal(k.ball[0][2], 11);
  assert.ok(k.ball[k.ball.length - 1][2] < 0, 'ball ends in the net');
  for (const p of k.ball) assert.ok(p.every(Number.isFinite));
  assert.ok(k.crossFrame > 0 && k.crossFrame < k.ball.length);
});

test('five kicks each, the score adds up and the next kick swaps roles', () => {
  let s = newGame();
  s = both(s, kick(3, 2), 3);             // a: goal (keeper went low left)
  assert.equal(s.phase, 'choose');
  assert.deepEqual([s.kicker, s.keeper], ['b', 'a']);
  assert.equal(s.kicks[0].outcome, 'goal');
  assert.equal(s.deadlineAt, s.deadlineAt);
  s = both(s, kick(0, 0.9, 0.5), 4);      // b: saved (straight at the keeper)
  assert.equal(s.kicks[1].outcome, 'saved');
  const v = rules.view(s, 'a');
  assert.deepEqual(v.goals, { a: 1, b: 0 });
  assert.deepEqual(v.taken, { a: 1, b: 1 });
  assert.equal(v.kickNo, 3);
  assert.equal(v.sudden, false);
});

test('decided early when the other side can no longer catch up', () => {
  assert.equal(decided(withKicks([1, 0, 1, 0, 1, 0])), 'a');       // 3-0 with two left each
  assert.equal(decided(withKicks([1, 0, 1, 0, 1])), null);          // b still has 3 to take
  assert.equal(decided(withKicks([0, 1, 0, 1, 0, 1])), 'b');
  assert.equal(decided(withKicks([1, 1, 1, 1, 1, 1, 1, 1, 1, 0])), 'a'); // 5-4
  assert.equal(decided(withKicks([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])), null); // 5-5: sudden death
  assert.equal(decided(withKicks([1, 0, 1, 0], 3)), 'a');             // 2-0, b has one kick left
  assert.equal(decided(withKicks([1, 0, 0], 3)), null);
  assert.equal(decided(withKicks([1, 0, 1, 0, 0], 3)), 'a');       // 2-0, b has one kick left
});

test('sudden death: one kick each until one scores and the other does not', () => {
  const ten = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  assert.equal(decided(withKicks([...ten, 1])), null);              // pair incomplete
  assert.equal(decided(withKicks([...ten, 1, 1])), null);
  assert.equal(decided(withKicks([...ten, 0, 0])), null);
  assert.equal(decided(withKicks([...ten, 1, 0])), 'a');
  assert.equal(decided(withKicks([...ten, 0, 1])), 'b');
  // the whole flow through the rules: 3 kicks each all scored, then sudden death
  let s = newGame({ kicks: 3 });
  for (let i = 0; i < 6; i++) s = both(s, kick(i % 2 ? -2.6 : 2.6, 1.6), i % 2 ? 5 : 3, 20 + i);
  assert.equal(s.phase, 'choose');
  assert.equal(rules.view(s, 'a').sudden, true);
  s = both(s, kick(2.6, 1.6), 3, 40);                                  // a scores
  s = both(s, kick(0, 0.9, 0.5), 4, 41);                             // b saved
  assert.equal(s.phase, 'over');
  assert.deepEqual(rules.result(s), { winners: ['a'], draw: false, scores: { a: 4, b: 3 } });
  assert.equal(s.endedBy, 'sudden');
  assert.equal(rules.deadline(s), null);
  assert.equal(rules.validate(s, 'a', kick(0, 1)), 'game-over');
});

test('timeouts: missing choices are made for the player and the kick plays', () => {
  const s = newGame();
  assert.equal(rules.deadline(s), T0 + 15000);
  const t = rules.onDeadline(s, ctx(3, s.deadlineAt));
  assert.equal(t.phase, 'result');
  assert.equal(t.lastKick.auto.kick, true);
  assert.equal(t.lastKick.auto.dive, true);
  // only the keeper ran out: the kicker's own shot is kept
  const s1 = rules.apply(s, 'a', kick(-3, 2, 0.8), ctx());
  const t1 = rules.onDeadline(s1, ctx(4, s1.deadlineAt));
  assert.deepEqual(t1.lastKick.aim, { x: -3, y: 2 });
  assert.deepEqual(t1.lastKick.auto, { kick: false, dive: true });
  assert.ok(t1.lastKick.zone >= 0 && t1.lastKick.zone < 6);
  // watching time covers the animation plus a pause
  assert.equal(t1.deadlineAt, s1.deadlineAt + Math.round(t1.lastKick.ball.length * t1.lastKick.frameMs) + RESULT_MS_EXTRA);
  // a whole match of nothing but timeouts ends
  let m = newGame();
  let i = 0;
  while (m.phase !== 'over' && i++ < 100) m = rules.onDeadline(m, ctx(i, m.deadlineAt));
  assert.equal(m.phase, 'over');
  const r = rules.result(m);
  assert.ok(r.draw || r.winners.length === 1);
});

test('a player leaving ends the match for the other', () => {
  const s = rules.apply(newGame(), 'a', kick(1, 1), ctx());
  const l = rules.removePlayer(s, 'a', ctx());
  assert.equal(l.phase, 'over');
  assert.deepEqual(rules.result(l).winners, ['b']);
  assert.equal(l.endedBy, 'left');
  assert.equal(rules.view(l, 'b').mine, null);
  assert.deepEqual(rules.view(l, 'b').left, ['a']);
  assert.equal(rules.removePlayer(l, 'b', ctx()), l);
  assert.equal(rules.removePlayer(s, 'zz', ctx()), s);
});

test('apply never mutates the state it is given', () => {
  const s = newGame();
  const snap = JSON.stringify(s);
  const s1 = rules.apply(s, 'a', kick(1, 1), ctx());
  const s2 = rules.apply(s1, 'b', dive(1), ctx());
  rules.onDeadline(s2, ctx(1, s2.deadlineAt));
  rules.removePlayer(s2, 'a', ctx());
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(s2)), s2);
});

test('bot: legal moves at every level, only from its own view, fast', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    let s = newGame();
    const rng = mulberry32(17);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 200) {
      if (s.phase === 'choose') {
        for (const id of rules.actors(s)) {
          const t0 = performance.now();
          const out = botMove(rules.view(s, id), id, level, rng);
          assert.ok(performance.now() - t0 < 100, 'bot move under 100 ms');
          assert.ok(out && out.thinkMs >= 400, 'think time');
          assert.equal(rules.validate(s, id, out.move), null, JSON.stringify(out.move));
          s = rules.apply(s, id, out.move, { rng, now: T0 });
        }
      } else s = rules.onDeadline(s, { rng, now: T0 });
    }
    assert.equal(s.phase, 'over');
  }
  // nothing to do: null
  const s = rules.apply(newGame(), 'a', kick(1, 1), ctx());
  assert.equal(botMove(rules.view(s, 'a'), 'a', 'hard', mulberry32(1)), null);
  assert.equal(botMove(null, 'a', 'hard', mulberry32(1)), null);
});

test('bot strength over 200 matches: hard beats easy and random', async () => {
  const e = await playMatches('hard', 'easy', 200, 7);
  const r = await playMatches('hard', 'random', 200, 7);
  assert.ok(e.winA > 0.6, `hard vs easy ${e.winA}`);
  assert.ok(r.winA > 0.6, `hard vs random ${r.winA}`);
});
