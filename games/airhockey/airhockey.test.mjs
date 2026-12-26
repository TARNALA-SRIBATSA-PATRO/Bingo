import test from 'node:test';
import assert from 'node:assert/strict';
import game, { isLocalSeating } from './index.js';
import { newWorld, step, kick, dirFromDeg, W, H, PR, MR, G0, G1, MALLET_MAX, malletBounds } from './physics.js';
import { botMove, aiTarget } from './bot.js';
import { playLive } from './live.js';

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const LOCAL = ['me', 'bot-abc-1'];
const ONLINE = ['p1', 'p2'];
const live = (o = {}) => game.setup({ players: LOCAL, options: o, now: 0 });
const shoot = (o = {}, players = ONLINE) => game.setup({ players, options: { mode: 'shootout', ...o }, now: 0 });
const shot = (x, angle, power) => ({ type: 'shoot', x, angle, power });
const guard = (x) => ({ type: 'guard', x });

test('live play only on one device; online rooms get the shootout and are told why', () => {
  assert.equal(isLocalSeating(LOCAL), true);
  assert.equal(isLocalSeating(ONLINE), false);
  assert.equal(isLocalSeating(['me', 'p2']), false);
  assert.equal(isLocalSeating(['bot-1', 'me']), false);
  const s = live();
  assert.equal(s.mode, 'live');
  assert.equal(s.fallback, false);
  const o = game.setup({ players: ONLINE, options: {}, now: 0 });
  assert.equal(o.mode, 'shootout');
  assert.equal(o.fallback, true);
  assert.equal(game.view(o, 'p1').fallback, true);
  assert.equal(shoot().fallback, false);
  assert.throws(() => live({ goals: 3 }));
  assert.throws(() => live({ mode: 'online' }));
  assert.throws(() => game.setup({ players: ['a'], options: {} }));
  assert.throws(() => game.setup({ players: ['a', 'a'], options: {} }));
});

test('live: goals are reported in order by the device, first to N wins', () => {
  let s = live({ goals: 5 });
  assert.deepEqual(game.actors(s), ['me']);
  assert.equal(game.deadline(s), null);
  assert.equal(game.validate(s, 'bot-abc-1', { type: 'goal', n: 1, scorer: 'bot-abc-1' }), 'not-your-turn');
  assert.equal(game.validate(s, 'me', { type: 'goal', n: 2, scorer: 'me' }), 'stale-goal');
  assert.equal(game.validate(s, 'me', { type: 'goal', n: 1, scorer: 'x' }), 'bad-move');
  assert.equal(game.validate(s, 'me', { type: 'goal', n: 1, scorer: 'me', extra: 1 }), 'bad-move');
  for (let k = 1; k <= 4; k++) s = game.apply(s, 'me', { type: 'goal', n: s.point + 1, scorer: 'me' });
  s = game.apply(s, 'me', { type: 'goal', n: s.point + 1, scorer: 'bot-abc-1' });
  assert.equal(s.serve, 0, 'the side that conceded serves');
  assert.equal(s.phase, 'play');
  s = game.apply(s, 'me', { type: 'goal', n: s.point + 1, scorer: 'me' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s), { winners: ['me'], draw: false, scores: { me: 5, 'bot-abc-1': 1 } });
  // a forged state with online seats in live mode still refuses goal reports
  const forged = { ...live(), players: ONLINE, score: { p1: 0, p2: 0 } };
  assert.equal(game.validate(forged, 'p1', { type: 'goal', n: 1, scorer: 'p1' }), 'not-your-turn');
});

test('shootout: simultaneous hidden picks, then the server settles the kick', () => {
  let s = shoot({ kicks: 3 });
  assert.equal(s.cur.shooter, 'p1');
  assert.deepEqual(game.actors(s).sort(), ['p1', 'p2']);
  assert.equal(game.validate(s, 'p2', shot(0.5, 270, 1)), 'bad-move', 'the keeper cannot shoot');
  assert.equal(game.validate(s, 'p1', guard(0.5)), 'bad-move');
  for (const bad of [shot(0.1, 270, 1), shot(0.5, 90, 1), shot(0.5, 270, 0), shot(0.5, NaN, 1), { ...shot(0.5, 270, 1), y: 1 }, null, [], 'x'])
    assert.notEqual(game.validate(s, 'p1', bad), null, JSON.stringify(bad));
  for (const bad of [guard(0), guard(2), guard('0.5'), { type: 'guard' }]) assert.notEqual(game.validate(s, 'p2', bad), null);
  s = game.apply(s, 'p1', shot(0.5, 263, 0.9), { now: 100 });
  // hidden: the keeper sees only that the shot is in
  const vk = game.view(s, 'p2');
  assert.equal(vk.cur.shot, null);
  assert.equal(vk.cur.shotIn, true);
  assert.equal(JSON.stringify(vk).includes('263'), false, 'no trace of the hidden aim');
  assert.equal(JSON.stringify(game.view(s, null)).includes('263'), false);
  assert.deepEqual(game.view(s, 'p1').cur.shot, { x: 0.5, angle: 263, power: 0.9 });
  assert.equal(game.validate(s, 'p1', shot(0.5, 270, 1)), 'already-picked');
  assert.deepEqual(game.actors(s), ['p2']);
  s = game.apply(s, 'p2', guard(0.6), { now: 200 });
  assert.equal(s.phase, 'show');
  assert.equal(s.kicks.length, 1);
  const k = s.kicks[0];
  assert.equal(k.goal, kick(0.5, 263, 0.9, 0.6).goal, 'same physics as the shared kick()');
  assert.equal(game.view(s, 'p2').kicks[0].shot.angle, 263, 'revealed after the kick');
  s = game.onDeadline(s, { now: 99999 });
  assert.equal(s.cur.shooter, 'p2', 'turns alternate');
});

test('shootout: early finish, sudden death, time-outs and the result', () => {
  // p1 scores every time, p2 never: decided before all kicks
  const G = { goalShot: null, missShot: shot(0.5, 200, 0.5) };
  for (let a = 230; a < 310 && !G.goalShot; a += 0.5) if (kick(0.5, a, 1, 0.66).goal) G.goalShot = shot(0.5, a, 1);
  assert.ok(G.goalShot, 'a shot that beats a keeper on the far side');
  let s = shoot({ kicks: 3 });
  let n = 0;
  while (s.phase !== 'over' && n++ < 20) {
    if (s.phase === 'show') { s = game.onDeadline(s, { now: n * 10000 }); continue; }
    const c = s.cur;
    s = game.apply(s, c.shooter, c.shooter === 'p1' ? G.goalShot : G.missShot, { now: n * 10000 });
    if (s.phase === 'pick') s = game.apply(s, c.keeper, guard(0.66), { now: n * 10000 + 1 });
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p1');
  assert.ok(s.kicks.length < 6, 'ends once p2 cannot catch up');
  assert.deepEqual(game.result(s).winners, ['p1']);
  // all misses: sudden death until the cap, then a draw
  let t = shoot({ kicks: 3 });
  for (n = 0; t.phase !== 'over' && n < 200; n++) {
    if (t.phase === 'show') { t = game.onDeadline(t, { now: n }); continue; }
    t = game.onDeadline(t, { rng: () => 0.5, now: n }); // both time out: centre shot against a centre keeper
  }
  assert.equal(t.phase, 'over');
  assert.equal(game.result(t).draw, true);
  assert.equal(t.kicks.length, 2 * (3 + 10));
  assert.ok(t.kicks[0].auto.length === 2);
});

test('physics: deterministic, the puck never leaves the table except through a goal mouth', () => {
  const rng = mulberry(5);
  for (let k = 0; k < 1000; k++) {
    const w = newWorld(k % 2);
    const [c, s] = dirFromDeg(rng() * 360);
    const sp = rng() * 6;
    w.puck.vx = c * sp; w.puck.vy = s * sp;
    w.puck.x = PR + rng() * (W - 2 * PR); w.puck.y = PR + rng() * (H - 2 * PR);
    const targets = [[rng(), H / 2 + rng() * H / 2], [rng(), rng() * H / 2]];
    let goal = -1;
    for (let i = 0; i < 2400 && goal < 0; i++) {
      if (i % 30 === 0) { targets[0] = [rng(), H / 2 + rng() * H / 2]; targets[1] = [rng(), rng() * H / 2]; }
      const ev = step(w, targets);
      goal = ev.goal;
      const p = w.puck;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert.ok(p.x >= PR - 1e-9 && p.x <= W - PR + 1e-9, 'inside the side rails');
      if (p.y < PR - 1e-9 || p.y > H - PR + 1e-9) assert.ok(p.x > G0 - 1e-9 && p.x < G1 + 1e-9, 'only past the end rails inside a goal mouth');
      for (let s2 = 0; s2 < 2; s2++) {
        const m = w.m[s2], b = malletBounds(s2);
        assert.ok(m.x >= b.x0 - 1e-9 && m.x <= b.x1 + 1e-9 && m.y >= b.y0 - 1e-9 && m.y <= b.y1 + 1e-9, 'mallet in its half');
      }
    }
  }
  // determinism
  const a = newWorld(0), b = newWorld(0);
  a.puck.vx = b.puck.vx = 1.3; a.puck.vy = b.puck.vy = -2.1;
  for (let i = 0; i < 2000; i++) { step(a, [[0.3, 1.3], [0.6, 0.2]]); step(b, [[0.3, 1.3], [0.6, 0.2]]); }
  assert.deepEqual(a, b);
  assert.deepEqual(kick(0.4, 260, 0.8, 0.5, { frames: true }), kick(0.4, 260, 0.8, 0.5, { frames: true }));
});

test('players leaving end the match for the other', () => {
  const s = game.removePlayer(shoot(), 'p1');
  assert.equal(s.phase, 'over');
  assert.deepEqual(game.result(s).winners, ['p2']);
  const t = game.removePlayer(live(), 'bot-abc-1');
  assert.deepEqual(game.result(t).winners, ['me']);
  assert.equal(game.removePlayer(t, 'me'), t);
});

test('bots: shootout picks are legal and blind; live bot stays in its half; hard beats easy', () => {
  const rng = mulberry(8);
  let s = shoot({ kicks: 5 }, ['p1', 'bot-x']);
  for (let n = 0; n < 40 && s.phase !== 'over'; n++) {
    if (s.phase === 'show') { s = game.onDeadline(s, { now: n }); continue; }
    for (const id of game.actors(s)) {
      const lvl = ['easy', 'medium', 'hard'][n % 3];
      const { move, thinkMs } = botMove(game.view(s, id), id, lvl, rng);
      assert.ok(thinkMs >= 400 && thinkMs <= 2500);
      assert.equal(game.validate(s, id, move), null, JSON.stringify(move));
      s = game.apply(s, id, move, { now: n });
      if (s.phase !== 'pick') break;
    }
  }
  assert.equal(s.phase, 'over');
  assert.equal(botMove(game.view(live(), 'bot-abc-1'), 'bot-abc-1', 'hard', rng).move, null, 'live: the board drives the bot');
  // live bot
  const w = newWorld(1);
  const mem = {};
  for (let i = 0; i < 600; i++) {
    const t0 = performance.now();
    const a = aiTarget(w, 1, 'hard', mem);
    assert.ok(performance.now() - t0 < 5);
    assert.ok(a.speed <= MALLET_MAX);
    step(w, [null, a.target]);
  }
  let hard = 0;
  for (let seed = 1; seed <= 6; seed++) if (playLive([{ level: 'hard' }, { level: 'easy' }], { seed, maxSteps: 240 * 240 }).winner === 0) hard++;
  assert.ok(hard >= 5, `hard beat easy ${hard}/6`);
});
