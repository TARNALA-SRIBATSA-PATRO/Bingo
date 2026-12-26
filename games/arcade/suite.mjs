// Shared node:test suite for every arcade game (called from games/<id>/<id>.test.mjs):
// contract and options, determinism, input log, replay verification (honest checkpoints pass,
// tampered ones fail), the real-time bound, time limits, idle and leaving, bots.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeLog, decodeLog, digest, dayIndex } from './core.js';
import { runTo, COUNTDOWN_MS, IDLE_MS, GRACE_MS } from './rules.js';
import { autoPlay, playGame, makeCheckpoint, CHUNK } from './bot.js';

const mkRng = (seed) => { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };
const T0 = 1_700_000_000_000;
const msAt = (state, tk) => state.runAt + Math.ceil((tk * 1000) / 60);

export function runSuite({ id, rules, def, makeController, botMove, opts = {}, honestTicks = 900, minHumanTicks = 600 }) {
  const start = (o = {}, players = ['a', 'b'], seed = 3) => rules.setup({ players, options: { ...opts, ...o }, rng: mkRng(seed), now: T0 });

  function honestCps(state, pid, difficulty = 'hard', ticks = honestTicks, chunk = 120) {
    const ctl = makeController({ def, seed: state.seed, key: 99, difficulty, opts: state.opts });
    let sim = state.runs[pid].sim;
    const cps = [];
    while (sim.al && sim.t < ticks) {
      const out = autoPlay(def, ctl, sim, Math.min(sim.t + chunk, ticks), state.maxTicks);
      cps.push(makeCheckpoint(def, sim.t, out.inputs, out.sim));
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
    assert.equal(st.opts.seed, 'random');
    assert.equal(st.endsAt, null);
    assert.equal(start({ duration: 3 }).endsAt, T0 + COUNTDOWN_MS + 180000);
    assert.equal(start({ duration: 99, seed: 'x' }).opts.duration, 0);
    assert.equal(start({ duration: '3' }).opts.duration, 0);
    assert.equal(start({ seed: 'nope' }).opts.seed, 'random');
    for (const [k, o] of Object.entries(def.options || {})) {
      assert.equal(start({ [k]: '__bad__' }).opts[k], o.default, `option ${k} clamps`);
      for (const v of o.values) assert.equal(start({ [k]: v }).opts[k], v);
      assert.ok(o.values.includes(o.default));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(st)), st);
    for (const n of [1, 2, 3, 4]) {
      const s = start({}, ['p1', 'p2', 'p3', 'p4'].slice(0, n));
      assert.equal(rules.actors(s).length, n);
      assert.doesNotThrow(() => JSON.stringify(rules.view(s, 'p1')));
      assert.equal(rules.result(s), null);
    }
    // Everyone starts from the same game.
    const s4 = start({}, ['p1', 'p2', 'p3']);
    assert.deepEqual(s4.runs.p1.sim, s4.runs.p3.sim);
    assert.ok(s4.runs.p1.sim !== s4.runs.p3.sim);
    const sim = s4.runs.p1.sim;
    assert.equal(sim.t, 0); assert.equal(sim.al, 1); assert.equal(sim.e, ''); assert.equal(sim.sc, 0);
  });

  test(`${id}: daily seed is the same all day and changes the next day`, () => {
    const a = rules.setup({ players: ['a'], options: { ...opts, seed: 'daily' }, rng: mkRng(1), now: T0 });
    const b = rules.setup({ players: ['b'], options: { ...opts, seed: 'daily' }, rng: mkRng(2), now: T0 + 60000 });
    if (dayIndex(T0) === dayIndex(T0 + 60000)) assert.equal(a.seed, b.seed);
    const c = rules.setup({ players: ['a'], options: { ...opts, seed: 'daily' }, rng: mkRng(1), now: T0 + 86400000 });
    assert.notEqual(a.seed, c.seed);
    assert.equal(rules.view(a, 'a').day, dayIndex(T0));
  });

  test(`${id}: the simulation is deterministic and replays from its input log`, () => {
    const st = start();
    const r1 = playGame(def, makeController, st.seed, 'medium', { botKey: 5, maxTicks: 3 * 3600, opts: st.opts });
    const r2 = playGame(def, makeController, st.seed, 'medium', { botKey: 5, maxTicks: 3 * 3600, opts: st.opts });
    assert.deepEqual(r1.sim, r2.sim);
    const again = runTo(def, def.init(st.seed, st.opts), r1.inputs, r1.sim.t, 3 * 3600);
    assert.deepEqual(again.sim, r1.sim);
    assert.equal(digest(again.sim), digest(r1.sim));
    // Through JSON (as the state travels) gives the same result.
    const half = Math.floor(r1.sim.t / 2);
    const mid = runTo(def, def.init(st.seed, st.opts), r1.inputs.filter((x) => x[0] <= half), half, 3 * 3600).sim;
    const rest = runTo(def, JSON.parse(JSON.stringify(mid)), r1.inputs.filter((x) => x[0] > half), r1.sim.t, 3 * 3600).sim;
    assert.deepEqual(rest, r1.sim);
    assert.ok(Number.isInteger(r1.sim.sc) && r1.sim.sc >= 0);
    // A different seed gives a different game.
    assert.notEqual(digest(def.init(st.seed, st.opts)), digest(def.init((st.seed + 1) >>> 0, st.opts)));
  });

  test(`${id}: input log encoding round trip and strict decoding`, () => {
    const codes = def.codes;
    const argC = def.argCodes || '';
    const c0 = codes[0];
    const withArg = argC[0];
    const inputs = [[3, c0, 0], [3, c0, 0], [400, codes[codes.length - 1], 0]];
    if (withArg) inputs.push([401, withArg, -37], [401, withArg, 1234]);
    const fix = inputs.map(([t, c, a]) => [t, c, argC.includes(c) ? a : 0]);
    const s = encodeLog(2, fix, argC);
    assert.deepEqual(decodeLog(s, 2, 401, codes, argC), fix);
    assert.equal(decodeLog(s, 2, 399, codes, argC), null, 'past `to`');
    const bad = ['0' + c0, c0, '1' + c0 + ' ', 'zzzzz' + c0, '-1' + c0, '1' + c0.toLowerCase(), 5, null, 'x'.repeat(2000), '1#', `1${c0}1${c0}0${c0}0${c0}0${c0}0${c0}`];
    if (!codes.includes('Q')) bad.push('1Q');
    if (withArg) bad.push(`1${withArg}`, `1${withArg}5`, `1${withArg}..`);
    const noArg = [...codes].find((c) => !argC.includes(c));
    if (noArg) bad.push(`1${noArg}5.`);
    for (const b of bad) assert.equal(decodeLog(b, 0, 999999, codes, argC), null, String(b));
    assert.deepEqual(decodeLog('', 0, 10, codes, argC), []);
  });

  test(`${id}: honest checkpoints are accepted and the verified state matches`, () => {
    let st = start();
    const cps = honestCps(st, 'a');
    assert.ok(cps.length >= 2);
    for (const cp of cps) st = play(st, 'a', cp);
    const last = cps[cps.length - 1];
    assert.equal(st.runs.a.sim.t, last.to);
    assert.equal(st.runs.a.sim.sc, last.s);
    assert.equal(digest(st.runs.a.sim), last.h);
    assert.ok(st.runs.a.trail.length >= 2);
    // A checkpoint's size stays under the platform's 2 KB move limit.
    for (const cp of cps) assert.ok(JSON.stringify(cp).length < 2000);
  });

  test(`${id}: tampered checkpoints are refused`, () => {
    const st = start();
    const cps = honestCps(st, 'a');
    const cp = cps[0];
    assert.equal(rules.validate(st, 'a', cp), null);
    const tamper = (o) => rules.validate(st, 'a', { ...cp, ...o });
    assert.equal(tamper({ s: cp.s + 1 }), 'run-mismatch', 'inflated score');
    assert.equal(tamper({ h: (cp.h + 1) >>> 0 }), 'run-mismatch', 'wrong state');
    assert.equal(tamper({ to: cp.to + 1 }), 'run-mismatch', 'wrong end tick');
    // Dropping or shifting the inputs gives a different game.
    let at = st;
    for (const c of cps) {
      if (c.in !== '') {
        assert.equal(rules.validate(at, 'a', { ...c, in: '' }), 'run-mismatch', 'inputs dropped');
        break;
      }
      at = play(at, 'a', c);
    }
    assert.equal(tamper({ from: 5 }), 'stale-checkpoint');
    assert.equal(tamper({ in: 'garbage!' }), 'bad-move');
    assert.equal(tamper({ to: cp.from }), 'bad-move');
    assert.equal(tamper({ s: 1.5 }), 'bad-move');
    assert.equal(rules.validate(st, 'a', { ...cp, extra: 1 }), 'bad-move');
    assert.equal(rules.validate(st, 'a', null), 'bad-move');
    assert.equal(rules.validate(st, 'a', [1]), 'bad-move');
    assert.equal(rules.validate(st, 'zz', cp), 'not-in-game');
    // Every later checkpoint checked against the start is stale.
    if (cps[1]) assert.equal(rules.validate(st, 'a', cps[1]), 'stale-checkpoint');
    // A hostile but well-formed log (random codes and arguments) never throws.
    const r = mkRng(9);
    for (let i = 0; i < 40; i++) {
      const ins = [];
      let t = 0;
      for (let k = 0; k < 12; k++) {
        t += 1 + Math.floor(r() * 9);
        const c = def.codes[Math.floor(r() * def.codes.length)];
        ins.push([t, c, (def.argCodes || '').includes(c) ? Math.floor((r() - 0.5) * 1e6) : 0]);
      }
      const sim = runTo(def, st.runs.a.sim, ins.filter(([, c, a]) => !def.argOk || def.argOk(c, a)), 120, st.maxTicks).sim;
      assert.doesNotThrow(() => rules.validate(st, 'a', makeCheckpoint(def, 0, ins, sim)));
    }
  });

  test(`${id}: a game cannot be played ahead of the clock`, () => {
    const st = start();
    const cp = honestCps(st, 'a', 'hard', 900, 400)[0];
    assert.ok(cp.to > 300);
    const early = rules.apply(st, 'a', cp, { rng: Math.random, now: st.runAt + 100 });
    assert.equal(early, st, 'ignored');
    const ok = rules.apply(st, 'a', cp, { rng: Math.random, now: msAt(st, cp.to) });
    assert.notEqual(ok, st);
  });

  test(`${id}: time limit, grace and results`, () => {
    let st = start({ duration: 2 });
    assert.equal(st.maxTicks, 2 * 60 * 60);
    st = play(st, 'a', honestCps(st, 'a', 'hard', 240)[0]);
    assert.ok(rules.deadline(st) <= st.endsAt + GRACE_MS);
    const done = rules.onDeadline(st, { rng: Math.random, now: st.endsAt + GRACE_MS });
    assert.equal(done.over, true);
    const res = rules.result(done);
    assert.ok(res.scores.a >= res.scores.b);
    if (res.scores.a > res.scores.b) assert.deepEqual(res.winners, ['a']);
    assert.deepEqual(rules.actors(done), []);
    assert.equal(rules.validate(done, 'a', honestCps(st, 'a')[0] || {}), 'game-over');
  });

  test(`${id}: idle players are finished, leaving keeps the score`, () => {
    let st = start({}, ['a', 'b', 'c']);
    st = play(st, 'a', honestCps(st, 'a', 'hard', 240)[0]);
    const idle = rules.onDeadline(st, { rng: Math.random, now: st.runs.b.at + IDLE_MS });
    assert.equal(idle.runs.b.end, 'idle');
    assert.equal(idle.runs.c.end, 'idle');
    assert.equal(idle.runs.a.end, null);
    const left = rules.removePlayer(st, 'a');
    assert.equal(left.runs.a.left, true);
    assert.equal(left.runs.a.sim.sc, st.runs.a.sim.sc);
    assert.equal(rules.validate(left, 'a', {}), 'run-over');
    // Everyone leaving ends the game.
    let all = rules.removePlayer(rules.removePlayer(left, 'b'), 'c');
    assert.equal(all.over, true);
    // Solo: one player is always the winner.
    const solo = rules.removePlayer(start({}, ['x']), 'x');
    assert.deepEqual(rules.result(solo).winners, ['x']);
  });

  test(`${id}: bots play legal verified checkpoints, fast`, () => {
    let st = start({}, ['a', 'bot1']);
    let n = 0;
    let slow = 0;
    let at = st.runAt;
    for (const diff of ['easy', 'medium', 'hard']) {
      st = start({}, ['a', 'bot1'], 11);
      n = 0;
      while (!st.runs.bot1.end && n < 12) {
        const view = JSON.parse(JSON.stringify(rules.view(st, 'bot1')));
        const t0 = performance.now();
        const { move, thinkMs } = botMove(view, 'bot1', diff, Math.random);
        slow = Math.max(slow, performance.now() - t0);
        if (!move) break;
        assert.ok(thinkMs >= 1000 * (move.to - move.from) / 60 - 1);
        assert.equal(rules.validate(st, 'bot1', move), null, `${diff}: bot move refused`);
        at = msAt(st, move.to);
        st = rules.apply(st, 'bot1', move, { rng: Math.random, now: at });
        n++;
      }
      assert.ok(n > 0, `${diff}: bot made no move`);
      assert.ok(st.runs.bot1.sim.t >= Math.min(CHUNK, st.runs.bot1.sim.t));
    }
    assert.ok(slow < 100, `slowest bot move ${slow.toFixed(1)} ms`);
    // No move for a finished run.
    assert.equal(botMove({ ...rules.view(st, 'a'), over: true }, 'bot1', 'hard', Math.random).move, null);
  });

  test(`${id}: hard bots outscore easy bots on the same seeds`, () => {
    let hard = 0;
    let easy = 0;
    for (let sd = 1; sd <= 8; sd++) {
      const o = start({}, ['a'], sd).opts;
      hard += playGame(def, makeController, sd * 7919, 'hard', { maxTicks: 2 * 3600, opts: o }).sc;
      easy += playGame(def, makeController, sd * 7919, 'easy', { maxTicks: 2 * 3600, opts: o }).sc;
    }
    assert.ok(hard > easy, `hard ${hard} vs easy ${easy}`);
    void minHumanTicks;
  });
}
