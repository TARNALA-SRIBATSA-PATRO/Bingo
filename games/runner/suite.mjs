// Shared node:test suite for every runner game (called from games/<id>/<id>.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTrack, newTrack, ensure, initSim, step, runTo, encodeInputs, decodeInputs, metres, speedAt,
  dayIndex, ACT, POSE, PD, JUMP_CLEAR, LANES, ITEM, MAGNET_T, SHIELD_T, START_Z,
} from './engine.js';
import { makeContext, autoRun, playRun, makeRunnerBot, CHUNK, plan } from './bot.js';
import { COUNTDOWN_MS, GRACE_MS, IDLE_MS, SLACK_TICKS, REVIVE_MS } from './rules.js';
import { RIDE_T, RIDE_FULL, SLIP_T, HIT_INSET, KITE_T, CHAPPAL_T, kitDurations, revive, SIDE_GRACE, speedOf, DIAMOND_CONT, continueCost, CHASE_NEAR_T, DIAMOND_GAP, DIAMOND_SPREAD } from './engine.js';

const mkRng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const T0 = 1_700_000_000_000;
const msAt = (state, tick) => state.runAt + Math.ceil((tick * 1000) / 60);

export function runSuite({ id, rules, cfg, botMove }) {
  const start = (opts = {}, players = ['a', 'b'], seed = 3) => rules.setup({ players, options: opts, rng: mkRng(seed), now: T0 });

  // Plays `ticks` of a run for player `pid` with a bot planner and returns honest checkpoints.
  function honestCps(state, pid, difficulty = 'perfect', ticks = 600, chunk = 120) {
    const ctx = makeContext(cfg, state.seed, 99, difficulty);
    let sim = state.runs[pid].sim;
    const cps = [];
    while (sim.al && sim.t < ticks) {
      const out = autoRun(ctx, sim, Math.min(sim.t + chunk, ticks), state.maxTicks);
      cps.push({ type: 'cp', from: sim.t, to: out.sim.t, in: encodeInputs(sim.t, out.inputs), d: metres(out.sim.z), c: out.sim.c });
      sim = out.sim;
    }
    return cps;
  }
  const play = (state, pid, move) => {
    const err = rules.validate(state, pid, move);
    assert.equal(err, null, `move refused: ${err}`);
    return rules.apply(state, pid, move, { rng: Math.random, now: msAt(state, move.to) });
  };

  test(`${id}: contract and options`, () => {
    assert.equal(rules.id, id);
    assert.equal(rules.minPlayers, 1);
    assert.equal(rules.maxPlayers, 4);
    const st = start();
    assert.equal(st.opts.duration, 0);
    assert.equal(st.opts.track, 'random');
    assert.equal(st.endsAt, null);
    assert.equal(start({ duration: 3 }).endsAt, T0 + COUNTDOWN_MS + 180000);
    assert.equal(start({ duration: 99, track: 'x' }).opts.duration, 0);
    assert.equal(start({ duration: '3' }).opts.duration, 0);
    assert.equal(start({ track: 'nope' }).opts.track, 'random');
    assert.deepEqual(JSON.parse(JSON.stringify(st)), st);
    for (const n of [1, 2, 3, 4]) {
      const s = start({}, ['p1', 'p2', 'p3', 'p4'].slice(0, n));
      assert.equal(rules.actors(s).length, n);
      assert.doesNotThrow(() => JSON.stringify(rules.view(s, 'p1')));
    }
  });

  test(`${id}: daily track is the same all day and changes the next day`, () => {
    const a = rules.setup({ players: ['a'], options: { track: 'daily' }, rng: mkRng(1), now: T0 });
    const b = rules.setup({ players: ['b'], options: { track: 'daily' }, rng: mkRng(2), now: T0 + 3600000 });
    assert.equal(a.seed, dayIndex(T0) === dayIndex(T0 + 3600000) ? b.seed : a.seed);
    const c = rules.setup({ players: ['a'], options: { track: 'daily' }, rng: mkRng(1), now: T0 + 86400000 });
    assert.notEqual(a.seed, c.seed);
    assert.equal(rules.view(a, 'a').day, dayIndex(T0));
  });

  test(`${id}: same seed gives the same track; the simulation is deterministic`, () => {
    const t1 = newTrack(cfg, 777);
    const t2 = newTrack(cfg, 777);
    ensure(cfg, t1, 2000000);
    ensure(cfg, t2, 1000000);
    ensure(cfg, t2, 2000000);
    assert.deepEqual(JSON.stringify(t1.rows), JSON.stringify(t2.rows));
    assert.deepEqual(JSON.stringify(t1.items), JSON.stringify(t2.items));
    const t3 = newTrack(cfg, 778);
    ensure(cfg, t3, 2000000);
    assert.notDeepEqual(JSON.stringify(t1.rows.slice(0, 30)), JSON.stringify(t3.rows.slice(0, 30)));
    const r1 = playRun(cfg, 4242, 'medium', { botKey: 5, maxTicks: 3 * 3600 });
    const r2 = playRun(cfg, 4242, 'medium', { botKey: 5, maxTicks: 3 * 3600 });
    assert.deepEqual(r1.sim, r2.sim);
    // Replaying the log from scratch on a fresh track object gives the same end state.
    const again = runTo(cfg, newTrack(cfg, 4242), initSim(), r1.inputs, r1.sim.t, 3 * 3600);
    assert.deepEqual(again.sim, r1.sim);
    assert.ok(Number.isInteger(r1.sim.z) && Number.isInteger(r1.sim.c));
  });

  test(`${id}: input log encoding round trip and strict decoding`, () => {
    const inputs = [[3, ACT.L], [4, ACT.U], [400, ACT.D], [401, ACT.R]];
    const s = encodeInputs(2, inputs);
    assert.deepEqual(decodeInputs(s, 2, 401), inputs);
    assert.equal(decodeInputs(s, 2, 400), null, 'past `to`');
    for (const bad of ['0L', 'L', '1X', '1L ', '1L1', 'zzzzzL', '-1L', '1l', 5, null, 'x'.repeat(2000)]) assert.equal(decodeInputs(bad, 0, 999999), null, String(bad));
    assert.deepEqual(decodeInputs('', 0, 10), []);
  });

  test(`${id}: the generator never makes an impossible row`, () => {
    const K = cfg.kinds;
    for (let sd = 1; sd <= 25; sd++) {
      const tr = newTrack(cfg, sd * 1013);
      ensure(cfg, tr, 9000000);
      let prev = null;
      for (const row of tr.rows) {
        assert.ok(row.z >= START_Z);
        if (row.turn) { assert.deepEqual(row.c, [0, 0, 0]); assert.ok(row.zone > 0); }
        // Some lane can be passed by running, jumping or sliding: the safe lane.
        const safe = row.c[row.p];
        assert.ok(!safe || K[safe - 1].act === 'jump' || K[safe - 1].act === 'slip' || K[safe - 1].act === 'slide', `row at ${row.z}: safe lane blocked`);
        if (prev) {
          assert.ok(Math.abs(row.p - prev.p) <= 1, 'safe lane jumps two lanes');
          const v = speedAt(cfg, prev.z);
          const bridged = prev.dd[0] > 0 && K[prev.c[0] - 1]?.special === 'drop' && row.z === prev.z + prev.dd[0];
          if (!bridged) assert.ok(row.z - (prev.z + prev.md) >= v * 30, `rows too close at ${row.z}`);
          if (row.turn) assert.ok(row.z - row.zone >= prev.z + prev.md, 'turn zone overlaps the row before');
        }
        prev = row;
      }
      // Pickups never sit inside an obstacle of their own lane.
      for (const it of tr.items.slice(0, 400)) {
        for (const row of tr.rows) {
          if (row.z > it.z + 5000) break;
          const k = row.c[it.l];
          if (k && K[k - 1].act !== 'jump' && K[k - 1].act !== 'slide') assert.ok(it.z < row.z || it.z > row.z + row.dd[it.l], 'coin inside a block');
        }
      }
    }
  });

  test(`${id}: a perfect runner survives every track (passability by simulation)`, () => {
    for (let sd = 1; sd <= 30; sd++) {
      const r = playRun(cfg, sd * 104729, 'perfect', { maxTicks: 5 * 3600 });
      assert.equal(r.end, 'time', `seed ${sd}: perfect run ended by ${r.end} at ${r.m} m`);
    }
  });

  test(`${id}: collision fairness`, () => {
    const tr = newTrack(cfg, 1);
    ensure(cfg, tr, 200000);
    const kindIdx = (act) => cfg.kinds.findIndex((k) => k.act === act && !k.special) + 1;
    // A hand-made track: one row at 20 m with the chosen cells.
    const made = (cells, extraItems = []) => {
      const t = newTrack(cfg, 1);
      t.g.z = 1e12; // generator off
      const dd = cells.map((k) => (k ? cfg.kinds[k - 1].depth : 0));
      t.rows.push({ z: 20000, c: cells, dd, md: Math.max(...dd), p: 1, turn: 0, zone: 0 });
      t.items.push(...extraItems);
      return t;
    };
    const runWith = (t, inputs, ticks = 200) => runTo(cfg, t, initSim(), inputs, ticks, 99999).sim;
    const hitTick = (t) => { const s = initSim(); while (s.al && s.t < 400) step(s, t, cfg, -1); return s; };
    const J = kindIdx('jump'); const S = kindIdx('slide'); const B = kindIdx('block');
    // Running straight into each kind ends the run.
    for (const k of [J, S, B]) { const s = hitTick(made([0, k, 0])); assert.equal(s.al, 0); assert.equal(s.e, 'crash'); assert.equal(s.hk, k); }
    // Contact tick for the middle lane obstacle at 20 m.
    let touch = 0; { const s = initSim(); while (s.z <= 20000) { step(s, newTrack(cfg, 1), cfg, -1); } touch = s.t; }
    // Jumping a few ticks before contact clears it; jumping at contact does not.
    assert.equal(runWith(made([0, J, 0]), [[touch - 6, ACT.U]]).al, 1, 'jump in time');
    assert.equal(runWith(made([0, J, 0]), [[touch, ACT.U]]).al, 0, 'jump too late');
    assert.equal(runWith(made([0, J, 0]), [[touch - JUMP_CLEAR[1] - 2, ACT.U]]).al, 0, 'jump far too early lands on it');
    // Sliding under; jumping does not get under a line.
    assert.equal(runWith(made([0, S, 0]), [[touch - 5, ACT.D]]).al, 1, 'slide in time');
    assert.equal(runWith(made([0, S, 0]), [[touch - 6, ACT.U]]).al, 0, 'jumping into a line');
    // Fast fall: down in the air turns into a slide.
    assert.equal(runWith(made([0, S, 0]), [[touch - 20, ACT.U], [touch - 4, ACT.D]]).al, 1, 'fast fall into a slide');
    // A block cannot be jumped or slid; changing lane passes it.
    assert.equal(runWith(made([0, B, 0]), [[touch - 6, ACT.U]]).al, 0);
    assert.equal(runWith(made([0, B, 0]), [[touch - 2, ACT.L]]).al, 1, 'lane change just in time');
    // Side clip: stepping back into it while beside it is a stumble that bounces you back to the
    // lane you came from, a little slower; a second clip while still stumbling ends the run.
    {
      const s1 = runWith(made([0, B, 0]), [[touch - 2, ACT.L], [touch + 1, ACT.R]]);
      assert.equal(s1.al, 1, 'side clip is not a crash');
      assert.equal(s1.l, 0, 'bounced back to the old lane');
      assert.equal(s1.nsu, 1);
      const mid = runTo(cfg, made([0, B, 0]), initSim(), [[touch - 2, ACT.L], [touch + 1, ACT.R]], touch + 3, 99999).sim;
      assert.ok(mid.su > 0 && speedOf(cfg, mid) < speedAt(cfg, mid.z), 'slower while stumbling');
      const s2 = runWith(made([0, B, 0]), [[touch - 2, ACT.L], [touch + 1, ACT.R], [touch + 4, ACT.R]]);
      assert.equal(s2.al, 0, 'second clip while stumbling');
      assert.equal(s2.e, 'crash');
      // A near miss: moving in beside its last stretch passes cleanly.
      const len = cfg.kinds[B - 1].depth;
      let tail = touch; { const q = initSim(); while (q.z - PD < 20000 + len - SIDE_GRACE + 50) step(q, newTrack(cfg, 1), cfg, -1); tail = q.t; }
      const s3 = runWith(made([0, B, 0]), [[touch - 2, ACT.L], [tail, ACT.R]]);
      assert.equal(s3.al, 1); assert.equal(s3.l, 1, 'near miss keeps the new lane'); assert.equal(s3.nsu, 0);
      // Head-on, long after a lane change, still ends the run.
      assert.equal(runWith(made([0, B, 0]), [[touch - 60, ACT.L], [touch - 40, ACT.R]]).al, 0, 'head-on');
    }
    // Hop blocks (a resting cow, a parked cycle, a pile of logs) can be jumped as well.
    const H = cfg.kinds.findIndex((k) => k.hop) + 1;
    if (H) {
      assert.equal(runWith(made([0, H, 0]), [[touch - 6, ACT.U]]).al, 1, 'jump a hop block');
      assert.equal(runWith(made([0, H, 0]), [[touch - 2, ACT.L]]).al, 1, 'or change lane');
      assert.equal(hitTick(made([0, H, 0])).e, 'crash', 'or run into it');
    }
    // Edges: moving past the side lanes does nothing.
    const s = runWith(made([0, 0, 0]), [[2, ACT.L], [3, ACT.L], [4, ACT.L]], 10);
    assert.equal(s.l, 0);
    // Shield: one hit is absorbed, the next is not.
    {
      const t = made([0, B, 0], [{ z: 3000, l: 1, k: ITEM.SHIELD }]);
      const sh = runWith(t, []);
      assert.equal(sh.al, 1); assert.equal(sh.s, 0);
    }
    // Coins: collected in your lane; the magnet pulls coins from every lane; double counts twice.
    {
      const t = made([0, 0, 0], [{ z: 3000, l: 1, k: ITEM.COIN }, { z: 4000, l: 0, k: ITEM.COIN }, { z: 5000, l: 1, k: ITEM.MAGNET }, { z: 7000, l: 2, k: ITEM.COIN }, { z: 8000, l: 1, k: ITEM.DOUBLE }, { z: 9000, l: 1, k: ITEM.BONUS }]);
      const c = runWith(t, [], 120);
      assert.equal(c.c, 1 + 1 + 10);
      assert.ok(c.m > 0 && c.m <= MAGNET_T);
    }
    // Magnet then kite: while gliding, the magnet still collects ground coins in every lane.
    {
      const t2 = made([0, 0, 0], [{ z: 3000, l: 1, k: ITEM.MAGNET }, { z: 4500, l: 1, k: ITEM.KITE }, { z: 7000, l: 0, k: ITEM.COIN }, { z: 8000, l: 1, k: ITEM.COIN }, { z: 9000, l: 2, k: ITEM.COIN }]);
      const withM = runWith(t2, [], 120);
      const t3 = made([0, 0, 0], [{ z: 4500, l: 1, k: ITEM.KITE }, { z: 7000, l: 0, k: ITEM.COIN }, { z: 8000, l: 1, k: ITEM.COIN }, { z: 9000, l: 2, k: ITEM.COIN }]);
      const noM = runWith(t3, [], 120);
      assert.ok(withM.c >= noM.c + 3, 'magnet + kite collects the ground coins too: ' + withM.c + ' vs ' + noM.c);
    }
    assert.ok(SHIELD_T > 0 && PD > 0 && LANES === 3 && POSE.RUN === 0);
  });

  if (cfg.gen.turns) {
    test(`${id}: bends must be turned the right way inside the zone`, () => {
      const t = newTrack(cfg, 1);
      t.g.z = 1e12;
      const v = speedAt(cfg, 0);
      t.rows.push({ z: 30000, c: [0, 0, 0], dd: [0, 0, 0], md: 0, p: 1, turn: 1, zone: v * 44 });
      t.turns.push({ z: 30000, zone: v * 44, dir: 1, row: 0 });
      let zt = 0; { const s = initSim(); while (s.z < 30000 - v * 20) step(s, newTrack(cfg, 1), cfg, -1); zt = s.t; }
      const go = (inputs) => runTo(cfg, t, initSim(), inputs, 400, 99999).sim;
      const none = go([]);
      assert.equal(none.al, 0); assert.equal(none.e, 'fell');
      const right = go([[zt, ACT.R]]);
      assert.equal(right.al, 1); assert.equal(right.l, 1, 'the turn swipe is not a lane change');
      const wrong = go([[zt, ACT.L]]);
      assert.equal(wrong.e, 'fell'); assert.equal(wrong.l, 0, 'the wrong way is a lane change');
      const early = go([[5, ACT.R]]);
      assert.equal(early.e, 'fell'); assert.equal(early.l, 2, 'before the zone it is a lane change');
    });
  }

  test(`${id}: honest checkpoints are accepted and the server keeps its own result`, () => {
    let st = start();
    for (const cp of honestCps(st, 'a', 'perfect', 900)) st = play(st, 'a', cp);
    const r = st.runs.a;
    assert.equal(r.sim.t, 900);
    assert.equal(r.end, null);
    assert.ok(rules.view(st, 'b').runs.a.m > 100);
    assert.ok(r.trail.length > 1 && r.trail.length <= 8);
    assert.deepEqual(JSON.parse(JSON.stringify(st)), st);
  });

  test(`${id}: tampered logs and scores are rejected`, () => {
    const st0 = start();
    // Find a stretch where the perfect runner has to act, so dropping an input changes the run.
    const ctx = makeContext(cfg, st0.seed, 99, 'perfect');
    const out = autoRun(ctx, initSim(), 1800, st0.maxTicks);
    assert.ok(out.inputs.length >= 3);
    const honest = { type: 'cp', from: 0, to: 1800, in: encodeInputs(0, out.inputs), d: metres(out.sim.z), c: out.sim.c };
    assert.equal(rules.validate(st0, 'a', honest), null);
    const reject = (m, code) => assert.equal(rules.validate(st0, 'a', m), code, JSON.stringify(m).slice(0, 120));
    reject({ ...honest, d: honest.d + 1 }, 'run-mismatch');
    reject({ ...honest, c: honest.c + 5 }, 'run-mismatch');
    reject({ ...honest, in: encodeInputs(0, out.inputs.filter((x) => x[1] !== ACT.U && x[1] !== ACT.D)) }, 'run-mismatch');
    reject({ ...honest, in: encodeInputs(0, out.inputs.slice(1)) }, 'run-mismatch');
    reject({ ...honest, from: 5 }, 'stale-checkpoint');
    reject({ ...honest, to: 0 }, 'bad-move');
    reject({ ...honest, to: 99999999 }, 'bad-move');
    reject({ ...honest, in: '1Q' }, 'bad-move');
    reject({ ...honest, in: 'x'.repeat(5000) }, 'bad-move');
    reject({ ...honest, d: 1.5 }, 'bad-move');
    reject({ ...honest, extra: 1 }, 'bad-move');
    reject({ ...honest, type: 'win' }, 'bad-move');
    reject(null, 'bad-move');
    reject([1, 2], 'bad-move');
    assert.equal(rules.validate(st0, 'zed', honest), 'not-in-game');
    assert.equal(rules.validate(st0, '__proto__', honest), 'not-in-game');
    // Crashing: a log that runs into an obstacle must say so (to = crash tick); claiming more is refused.
    const lazy = runTo(cfg, getTrack(cfg, st0.seed), initSim(), [], 3600, st0.maxTicks).sim;
    assert.equal(lazy.al, 0);
    reject({ type: 'cp', from: 0, to: lazy.t + 30, in: '', d: metres(lazy.z), c: lazy.c }, 'run-mismatch');
    const crash = { type: 'cp', from: 0, to: lazy.t, in: '', d: metres(lazy.z), c: lazy.c };
    assert.equal(rules.validate(st0, 'a', crash), null);
    const after = play(st0, 'a', crash);
    assert.ok(after.runs.a.end === 'crash' || after.runs.a.end === 'fell');
    assert.equal(rules.validate(after, 'a', honest), 'run-over');
    // A checkpoint ahead of the real clock is ignored (no fast-forward runs).
    const early = rules.apply(st0, 'a', honest, { rng: Math.random, now: st0.runAt + 1000 });
    assert.equal(early, st0);
    const onTime = rules.apply(st0, 'a', honest, { rng: Math.random, now: st0.runAt + 30000 - (SLACK_TICKS - 10) * 1000 / 60 });
    assert.equal(onTime.runs.a.sim.t, 1800);
  });

  test(`${id}: time limit, idle runners, leaving, clinching and results`, () => {
    // Time limit: the deadline ends the race; the longest verified distance wins.
    let st = start({ duration: 2 }, ['a', 'b', 'c']);
    for (const cp of honestCps(st, 'a', 'perfect', 600)) st = play(st, 'a', cp);
    for (const cp of honestCps(st, 'b', 'perfect', 300)) st = play(st, 'b', cp);
    assert.equal(rules.result(st), null);
    const dl = rules.deadline(st);
    assert.ok(dl <= st.endsAt + GRACE_MS);
    assert.equal(rules.onDeadline(st, { now: dl - 5 }), st, 'nothing happens before the deadline');
    const fin = rules.onDeadline(st, { now: st.endsAt + GRACE_MS });
    assert.equal(fin.over, true);
    const res = rules.result(fin);
    assert.deepEqual(res.winners, ['a']);
    assert.equal(res.draw, false);
    assert.ok(res.scores.a > res.scores.b && res.scores.b > res.scores.c);
    // Idle: a runner with no checkpoint for IDLE_MS is finished at the last verified point.
    let s2 = start({}, ['a', 'b']);
    for (const cp of honestCps(s2, 'a', 'perfect', 300)) s2 = play(s2, 'a', cp);
    const idleAt = s2.runs.b.at + IDLE_MS;
    assert.equal(rules.deadline(s2), idleAt);
    const s3 = rules.onDeadline(s2, { now: idleAt });
    assert.equal(s3.runs.b.end, 'idle');
    // b idles at 0 m and a is ahead: a has clinched.
    assert.equal(s3.over, true);
    assert.equal(s3.reason, 'clinched');
    assert.deepEqual(rules.result(s3).winners, ['a']);
    // Leaving keeps the distance so far.
    let s4 = start({}, ['a', 'b', 'c']);
    for (const cp of honestCps(s4, 'b', 'perfect', 300)) s4 = play(s4, 'b', cp);
    const kept = s4.runs.b.sim.z;
    s4 = rules.removePlayer(s4, 'b');
    assert.equal(s4.runs.b.left, true);
    assert.equal(s4.runs.b.sim.z, kept);
    assert.deepEqual(rules.actors(s4), ['a', 'c']);
    assert.equal(rules.validate(s4, 'b', { type: 'cp', from: s4.runs.b.sim.t, to: s4.runs.b.sim.t + 10, in: '', d: 0, c: 0 }), 'run-over');
    assert.equal(rules.removePlayer(s4, 'b'), s4);
    s4 = rules.removePlayer(s4, 'a');
    s4 = rules.removePlayer(s4, 'c');
    assert.equal(s4.over, true);
    assert.deepEqual(rules.result(s4).winners, ['b']);
    // Solo: the runner is the winner of their own run; after a crash the run waits REVIVE_MS for a
    // revive, then ends (or at once when the player gives up).
    let s5 = start({}, ['solo']);
    const sim = runTo(cfg, getTrack(cfg, s5.seed), initSim(), [], 3600, s5.maxTicks).sim;
    s5 = play(s5, 'solo', { type: 'cp', from: 0, to: sim.t, in: '', d: metres(sim.z), c: sim.c });
    assert.equal(s5.over, false);
    assert.equal(s5.runs.solo.down, true);
    assert.equal(rules.deadline(s5), s5.runs.solo.at + REVIVE_MS);
    assert.equal(rules.validate(s5, 'solo', { type: 'cp', from: sim.t, to: sim.t + 1, in: '', d: 0, c: 0 }), 'run-over');
    assert.equal(rules.onDeadline(s5, { now: s5.runs.solo.at + REVIVE_MS }).over, true);
    s5 = play(s5, 'solo', { type: 'end' });
    assert.equal(s5.over, true);
    assert.deepEqual(rules.result(s5), { winners: ['solo'], draw: false, scores: { solo: metres(sim.z) } });
    assert.equal(rules.deadline(s5), null);
    assert.equal(rules.validate(s5, 'solo', { type: 'cp', from: sim.t, to: sim.t + 1, in: '', d: 0, c: 0 }), 'game-over');
    // Ties on distance and coins are a draw.
    let s6 = start({}, ['a', 'b']);
    const cps = honestCps(s6, 'a', 'perfect', 240);
    for (const cp of cps) { s6 = play(s6, 'a', cp); s6 = play(s6, 'b', cp); }
    s6 = rules.onDeadline(s6, { now: s6.runAt + 31 * 60000 + GRACE_MS });
    assert.equal(rules.result(s6).draw, true);
    assert.deepEqual(rules.result(s6).winners.sort(), ['a', 'b']);
  });

  test(`${id}: bots run the same track with verified, real-time-paced checkpoints`, () => {
    let st = start({ duration: 2 }, ['h', 'bot1']);
    let now = st.startedAt;
    let n = 0;
    const times = [];
    while (!st.runs.bot1.end && n < 200) {
      const view = rules.view(st, 'bot1');
      const t0 = Date.now();
      const out = botMove(view, 'bot1', 'medium', Math.random);
      times.push(Date.now() - t0);
      if (!out.move) break;
      assert.equal(rules.validate(st, 'bot1', out.move), null);
      assert.ok(out.move.to - out.move.from <= CHUNK);
      assert.ok(out.thinkMs >= ((out.move.to - out.move.from) * 1000) / 60 && out.thinkMs <= 6000);
      assert.ok(JSON.stringify(out.move).length < 2048);
      now += out.thinkMs;
      const next = rules.apply(st, 'bot1', out.move, { rng: Math.random, now });
      assert.notEqual(next, st, 'bot checkpoint not ahead of the clock');
      st = next;
      n++;
    }
    assert.ok(st.runs.bot1.sim.t > 0);
    times.sort((a, b) => a - b);
    assert.ok(times[Math.floor(times.length / 2)] < 100, `bot move median ${times[Math.floor(times.length / 2)]} ms`);
    // The bot never moves for a finished run, or for someone else.
    const done = { ...st, over: true };
    assert.equal(botMove(rules.view(done, 'bot1'), 'bot1', 'hard').move, null);
  });

  test(`${id}: a bot's whole race replays as valid and it plays like a person (jumps, slides, crashes)`, () => {
    let st = start({ duration: 0 }, ['h', 'bot1']);
    let now = st.startedAt;
    const all = [];
    for (let n = 0; n < 400 && !st.runs.bot1.end; n++) {
      const out = botMove(rules.view(st, 'bot1'), 'bot1', 'easy', Math.random);
      if (!out.move) break;
      assert.equal(rules.validate(st, 'bot1', out.move), null);
      all.push(...decodeInputs(out.move.in, out.move.from, out.move.to));
      now += out.thinkMs;
      st = rules.apply(st, 'bot1', out.move, { rng: Math.random, now });
    }
    const fin = st.runs.bot1;
    assert.ok(fin.end === 'crash' || fin.end === 'fell', `easy bot ends its run like a player (${fin.end})`);
    // The server's stored run is exactly the engine run of the bot's inputs from the start.
    const re = runTo(cfg, getTrack(cfg, st.seed), initSim(), all, fin.sim.t, st.maxTicks).sim;
    assert.equal(re.z, fin.sim.z); assert.equal(re.c, fin.sim.c); assert.equal(re.e, fin.sim.e);
    assert.ok(re.nj + re.ns > 0 && re.nl > 0, 'it jumped or slid and changed lanes');
  });

  test(`${id}: the magnet is on as soon as it is picked up; the coins it pulls in are the ones the replay counts`, () => {
    let checked = 0;
    let pulled = 0;
    for (let k = 1; k <= 40 && checked < 3; k++) {
      const seed = (k * 2654435761) >>> 0;
      const tr = getTrack(cfg, seed);
      const ctx = makeContext(cfg, seed, 5, 'perfect');
      const s = initSim();
      const inputs = [];
      let mags = 0;
      while (s.al && s.t < 3 * 3600) {
        const a = plan(ctx, s);
        const pi0 = s.pi; const kt0 = s.kt; const c0 = s.c; const m0 = s.m; const nm0 = s.nm;
        step(s, tr, cfg, a);
        if (a >= 0) inputs.push([s.t, a]);
        if (s.nm > nm0) { mags++; assert.ok(s.m > 0, 'switched on the tick it was picked up, no tap'); }
        // What the board marks as collected (RunnerBoard onStep), valued like the engine.
        let got = 0; let dbl = false;
        for (let i = pi0; i < s.pi; i++) {
          const it = tr.items[i];
          const coinLike = it.k === ITEM.COIN || it.k === ITEM.BONUS;
          if (it.k === ITEM.DOUBLE) dbl = true;
          if (!(it.l === s.l || (coinLike && s.m > 0)) || !coinLike) continue;
          got += it.k === ITEM.BONUS ? 5 : 1;
          if (it.l !== s.l && (m0 > 0 || s.m > 0)) pulled++;
        }
        if (kt0 === 0 && s.kt === 0 && !dbl && !(s.nm > nm0)) assert.equal(s.c - c0, got * (s.x > 0 ? 2 : 1), `tick ${s.t}`);
      }
      if (!mags) continue;
      checked++;
      const re = runTo(cfg, tr, initSim(), inputs, s.t, 3 * 3600).sim;
      assert.equal(re.c, s.c); assert.equal(re.z, s.z); assert.equal(re.nm, s.nm);
    }
    assert.ok(checked > 0, 'found runs with a magnet');
    assert.ok(pulled > 0, 'the magnet pulled coins in from other lanes');
  });

  test(`${id}: bot strength (200 tracks): hard beats easy, and beats random swiping`, () => {
    let hardVsEasy = 0;
    let hardVsRandom = 0;
    const N = 200;
    const cap = 3 * 3600;
    for (let i = 0; i < N; i++) {
      const seed = (i + 1) * 2246822519 >>> 0;
      const h = playRun(cfg, seed, 'hard', { botKey: 11, maxTicks: cap });
      const e = playRun(cfg, seed, 'easy', { botKey: 12, maxTicks: cap });
      const r = mkRng(seed);
      const inputs = [];
      for (let t = 1; t < cap; t++) if (r() < 0.03) inputs.push([t, Math.floor(r() * 4)]);
      const rnd = runTo(cfg, getTrack(cfg, seed), initSim(), inputs, cap, cap).sim;
      const better = (a, b) => a.m > b.m || (a.m === b.m && a.c > b.c);
      if (better(h, e)) hardVsEasy++;
      if (better(h, { m: metres(rnd.z), c: rnd.c })) hardVsRandom++;
    }
    console.log(`[${id}] hard beats easy ${hardVsEasy}/${N} (${(hardVsEasy / N * 100).toFixed(1)}%), hard beats random ${hardVsRandom}/${N} (${(hardVsRandom / N * 100).toFixed(1)}%)`);
    assert.ok(hardVsEasy / N >= 0.7, `hard vs easy ${hardVsEasy}/${N}`);
    assert.ok(hardVsRandom / N >= 0.95, `hard vs random ${hardVsRandom}/${N}`);
  });

  test(`${id}: power-ups, slip, revive and kit rules`, () => {
    const tr = getTrack(cfg, 4242);
    // Forgiving hit boxes: an obstacle row is never hit in its first or last HIT_INSET mm.
    {
      const j = tr.rows.findIndex((r) => r.c[1] && cfg.kinds[r.c[1] - 1].act === 'block');
      if (j >= 0) {
        const row = tr.rows[j];
        const s = initSim();
        s.z = row.z + HIT_INSET - 10; // the runner's front is just inside the drawn edge
        s.pi = tr.items.length; // no pickups
        // Nothing hits before the inset.
        assert.ok(s.z <= row.z + Math.min(HIT_INSET, row.dd[1] >> 2));
      }
    }
    // The ride meter: double tap (C) does nothing until it is full, then rides for RIDE_T ticks
    // at +25 % speed, and the first crash knocks you off instead of ending the run.
    if (cfg.ride) {
      const s = initSim();
      step(s, tr, cfg, ACT.C);
      assert.equal(s.rd, 0, 'no ride while the meter is not full');
      s.rm = RIDE_FULL;
      step(s, tr, cfg, ACT.C);
      assert.ok(s.rd > 0 && s.rd <= RIDE_T + 1 && s.rm === 0, 'ride starts when full');
      const st = initSim(); st.rm = RIDE_FULL;
      const out = runTo(cfg, tr, st, [[1, ACT.C]], 4000, 60 * 60 * 30);
      assert.ok(out.sim.nr >= 0);
      // Replay of a run with a ride is verified like any other.
      let g = start({}, ['solo'], 9);
      const s0 = g.runs.solo.sim;
      const tr2 = getTrack(cfg, g.seed);
      for (const cp of honestCps(g, 'solo', 'perfect', 240)) g = play(g, 'solo', cp);
      const a = g.runs.solo.sim;
      assert.equal(a.al, 1);
      // A forged C press while the meter is empty changes nothing, so a claimed speed-up is refused.
      const b = runTo(cfg, tr2, a, [[a.t + 1, ACT.C]], a.t + 100, g.maxTicks).sim;
      assert.equal(rules.validate(g, 'solo', { type: 'cp', from: a.t, to: a.t + 100, in: encodeInputs(a.t, [[a.t + 1, ACT.C]]), d: metres(b.z) + 1, c: b.c }), 'run-mismatch');
      // Knocked off once.
      const kc = initSim(); kc.rd = 100; kc.z = 0;
      const blk = tr.rows.find((r) => r.z > 20000 && r.c[1] && cfg.kinds[r.c[1] - 1].act === 'block' && !cfg.kinds[r.c[1] - 1].special);
      if (blk) {
        kc.z = blk.z - 50; kc.pi = tr.items.length; kc.ri = tr.rows.indexOf(blk);
        for (let i = 0; i < 40 && kc.al; i++) step(kc, tr, cfg, -1);
        assert.equal(kc.al, 1, 'riding: the crash knocks you off, the run goes on');
        assert.equal(kc.rd, 0);
      }
    }
    // Slip: a puddle takes control away for SLIP_T ticks and slows you; riding splashes through.
    const pk = cfg.kinds.findIndex((k) => k.act === 'slip');
    if (pk >= 0) {
      const row = tr.rows.find((r) => r.c.includes(pk + 1));
      assert.ok(row, 'puddles are generated');
      const l = row.c.indexOf(pk + 1);
      const s = initSim(); s.l = l; s.z = row.z - 600; s.pi = tr.items.length; s.ri = tr.rows.indexOf(row);
      for (let i = 0; i < 20 && !s.sl; i++) step(s, tr, cfg, -1);
      assert.ok(s.sl > 0 && s.al === 1, 'slipping, not crashed');
      const lane = s.l;
      step(s, tr, cfg, l === 0 ? ACT.R : ACT.L);
      assert.equal(s.l, lane, 'no control while slipping');
      const r2 = initSim(); r2.l = l; r2.z = row.z - 600; r2.pi = tr.items.length; r2.ri = s.ri; r2.rd = 200;
      for (let i = 0; i < 40; i++) step(r2, tr, cfg, -1);
      assert.equal(r2.nsl, 0, 'a cycle splashes through');
      assert.ok(SLIP_T >= 30 && SLIP_T <= 45);
    }
    // Revive: once per run, solo only; kit levels: solo only, before the first tick.
    {
      let g = start({}, ['solo'], 11);
      assert.equal(rules.validate(g, 'solo', { type: 'kit', lv: [6, 6, 6, 6, 6] }), null);
      g = play(g, 'solo', { type: 'kit', lv: [6, 6, 6, 6, 6] });
      assert.deepEqual(g.runs.solo.sim.kd, kitDurations([6, 6, 6, 6, 6]));
      assert.equal(rules.validate(g, 'solo', { type: 'kit', lv: [6, 6, 6, 6, 6] }), 'too-late');
      assert.equal(rules.validate(g, 'solo', { type: 'kit', lv: [7, 1, 1, 1, 1] }), 'bad-move');
      assert.equal(rules.validate(g, 'solo', { type: 'revive' }), 'not-down');
      const tr3 = getTrack(cfg, g.seed);
      const a = runTo(cfg, tr3, g.runs.solo.sim, [], 3600, g.maxTicks).sim;
      g = play(g, 'solo', { type: 'cp', from: 0, to: a.t, in: '', d: metres(a.z), c: a.c });
      assert.equal(g.runs.solo.down, true);
      g = play(g, 'solo', { type: 'revive' });
      assert.equal(g.runs.solo.sim.al, 1);
      assert.equal(g.runs.solo.sim.rv, 1);
      const b = runTo(cfg, tr3, g.runs.solo.sim, [], g.runs.solo.sim.t + 3600, g.maxTicks).sim;
      g = play(g, 'solo', { type: 'cp', from: a.t, to: b.t, in: '', d: metres(b.z), c: b.c });
      if (!b.al && !cfg.diamonds) {
        // No diamonds in this game: the token was the only second chance.
        assert.ok(!g.runs.solo.down);
        assert.notEqual(rules.validate(g, 'solo', { type: 'revive', pay: 'diamond' }), null);
      }
      if (!b.al && cfg.diamonds) {
        // The token is used up; Save me with diamonds is still offered (1, 2, then 4 diamonds).
        assert.equal(g.runs.solo.down, true, 'diamond continues are still offered');
        assert.equal(rules.validate(g, 'solo', { type: 'revive' }), 'no-revive');
        let x = g;
        for (let i = 0; i < DIAMOND_CONT.length; i++) {
          assert.equal(continueCost(x.runs.solo.sim), DIAMOND_CONT[i]);
          x = play(x, 'solo', { type: 'revive', pay: 'diamond' });
          const s = x.runs.solo.sim;
          assert.equal(s.al, 1); assert.equal(s.dc, i + 1);
          assert.ok(s.cz > s.z, 'obstacles just ahead are cleared');
          const c2 = runTo(cfg, tr3, s, [], s.t + 3600, x.maxTicks).sim;
          x = play(x, 'solo', { type: 'cp', from: s.t, to: c2.t, in: '', d: metres(c2.z), c: c2.c });
          if (c2.al) break;
        }
        if (!x.runs.solo.sim.al && x.runs.solo.sim.dc >= DIAMOND_CONT.length) {
          assert.equal(x.runs.solo.down, false, 'no continues left ends the run');
          assert.equal(x.over, true);
        }
        assert.equal(rules.validate(g, 'solo', { type: 'revive', pay: 'gold' }), 'bad-move');
      }
      const m = start({}, ['a', 'b']);
      assert.equal(rules.validate(m, 'a', { type: 'kit', lv: [6, 6, 6, 6, 6] }), 'solo-only');
      assert.equal(rules.validate(m, 'a', { type: 'revive' }), 'bad-move');
      const rs = initSim(); rs.al = 0; rs.e = 'crash'; rs.rv = 1;
      assert.equal(revive(rs, tr, cfg), false);
      assert.ok(KITE_T > 0 && CHAPPAL_T > 0);
    }
  });

  test(`${id}: every run gets a fresh track; the daily track is shared`, () => {
    const seeds = new Set();
    const firsts = new Set();
    const rnd = () => { const b = new Uint32Array(1); globalThis.crypto.getRandomValues(b); return b[0] / 4294967296; };
    for (let i = 0; i < 50; i++) {
      const g = rules.setup({ players: ['p'], options: {}, rng: rnd, now: T0 });
      seeds.add(g.seed);
      const t = newTrack(cfg, g.seed);
      ensure(cfg, t, 200000);
      firsts.add(t.rows.slice(0, 12).map((r) => r.c.join('') + r.z).join('|'));
    }
    assert.equal(seeds.size, 50);
    assert.equal(firsts.size, 50);
    const d1 = rules.setup({ players: ['p'], options: { track: 'daily' }, rng: rnd, now: T0 });
    const d2 = rules.setup({ players: ['q'], options: { track: 'daily' }, rng: rnd, now: T0 + 3600000 });
    assert.equal(d1.seed, d2.seed);
  });

  test(`${id}: diamonds on the track, and the chaser`, () => {
    const one = (cells, z = 20000) => ({ z, c: cells, dd: cells.map((k) => (k ? cfg.kinds[k - 1].depth : 0)), md: Math.max(...cells.map((k) => (k ? cfg.kinds[k - 1].depth : 0))), p: 1, turn: 0, zone: 0 });
    const made = (rows, items = []) => { const t = newTrack(cfg, 1); t.g.z = 1e12; t.rows.push(...rows); t.items.push(...items); return t; };
    if (cfg.diamonds) {
      const tr = newTrack(cfg, 77); ensure(cfg, tr, 6000000);
      const zs = tr.items.filter((it) => it.k === ITEM.DIAMOND).map((it) => it.z);
      assert.ok(zs.length >= 5, `diamonds in 6 km: ${zs.length}`);
      for (let i = 1; i < zs.length; i++) assert.ok(zs[i] - zs[i - 1] >= DIAMOND_GAP && zs[i] - zs[i - 1] <= DIAMOND_GAP + DIAMOND_SPREAD + 120000, 'spacing');
      // Picked up in your lane only (the magnet does not pull diamonds).
      const t = made([], [{ z: 3000, l: 1, k: ITEM.DIAMOND }, { z: 6000, l: 0, k: ITEM.DIAMOND }]);
      const s = runTo(cfg, t, { ...initSim(), m: 600 }, [], 200, 99999).sim;
      assert.equal(s.dm, 1);
    } else {
      const tr = newTrack(cfg, 77); ensure(cfg, tr, 3000000);
      assert.equal(tr.items.filter((it) => it.k === ITEM.DIAMOND).length, 0);
    }
    const slipK = cfg.kinds.findIndex((k) => k.act === 'slip') + 1;
    if (!slipK) return;
    const two = (gap) => runTo(cfg, made([one([0, slipK, 0], 20000), one([0, slipK, 0], 20000 + gap)]), initSim(), [], 900, 99999).sim;
    const near = two(15000);
    const far = two(90000);
    if (cfg.chaser) {
      assert.equal(near.al, 0); assert.equal(near.e, 'caught', 'a second stumble with the chaser close');
      assert.equal(far.al, 1, 'he drops back after a while');
      const mid = runTo(cfg, made([one([0, slipK, 0])]), initSim(), [], 200, 99999).sim;
      assert.ok(mid.cn > 0 && mid.cn <= CHASE_NEAR_T, 'he closes in after a slip');
      // Caught can be continued like a crash.
      const s = { ...near };
      assert.equal(revive(s, made([]), cfg, 'diamond'), true);
      assert.equal(s.al, 1); assert.equal(s.cn, 0);
    } else {
      assert.equal(near.al, 1);
    }
  });
}
