// Shared node:test suite for the racquet games (called from games/<id>/<id>.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAG_MS, SLACK_MS, SERVE_MS, IDLE_FORFEIT, KINDS, serveCourt, ttServer, classify, resolveShot,
  flightMs, windowMs, timing, MIN_T, MAX_T,
} from './engine.js';
import { randomMove } from './bot.js';
import { playMatch, mkRng } from './sim.js';

const T0 = 1_700_000_000_000;

export function runSuite({ id, rules, botMove, policy }) {
  const kind = id;
  const start = (opts = {}, seed = 3) => rules.setup({ players: ['a', 'b'], options: opts, rng: mkRng(seed), now: T0 });
  const hit = (extra = {}) => ({ type: 'hit', ax: 0, depth: 0.5, power: 0.5, ...extra });
  const serve = (s, extra = {}) => {
    const by = s.server;
    assert.equal(rules.validate(s, by, hit(extra)), null);
    return rules.apply(s, by, hit(extra), { now: T0 + 1000 });
  };
  // Answers the ball in flight with a perfectly timed hit (offset = T, arriving at T + 80 ms).
  const answer = (s, extra = {}, dOff = 0) => {
    const b = s.ball;
    const mv = hit({ offset: b.T + dOff, ...extra });
    assert.equal(rules.validate(s, b.recv, mv), null);
    return rules.apply(s, b.recv, mv, { now: b.at + b.T + dOff + 80 });
  };
  // Ends the current point (receiver leaves) and the pause.
  const losePoint = (s) => {
    const b = s.ball;
    let n = rules.apply(s, b.recv, { type: 'leave', offset: b.T + b.W + 5 }, { now: b.at + b.T + b.W + 50 });
    if (n.phase === 'point') n = rules.onDeadline(n, { now: n.until });
    return n;
  };
  const score = (s) => [s.score.a, s.score.b];

  test(`${id}: contract, options and plain JSON`, () => {
    assert.equal(rules.id, id);
    assert.equal(rules.minPlayers, 2);
    assert.equal(rules.maxPlayers, 2);
    const s = start();
    assert.equal(s.phase, 'serve');
    assert.deepEqual(rules.actors(s), [s.server]);
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
    assert.equal(rules.deadline(s), T0 + SERVE_MS);
    const bad = start({ points: 99, games: '3' });
    assert.deepEqual(bad.opts, kind === 'badminton' ? { points: 21, games: 1 } : { points: 11, games: 3 });
    assert.throws(() => rules.setup({ players: ['a'], options: {}, rng: mkRng(1), now: T0 }));
    // Nothing is secret on a court: the view is the same for both players and spectators.
    assert.deepEqual(rules.view(s, 'a'), rules.view(s, 'b'));
    assert.deepEqual(rules.view(s, null), rules.view(s, 'a'));
  });

  test(`${id}: flights are deterministic and bounded`, () => {
    for (const shot of Object.keys(KINDS[kind].shots)) {
      for (const p of [0, 0.5, 1]) {
        const t = flightMs(kind, shot, p, 0.8);
        assert.ok(t >= MIN_T && t <= MAX_T, `${shot} ${t}`);
        assert.equal(t, flightMs(kind, shot, p, 0.8));
      }
    }
    const g = { ax: 0.5, depth: 0.7, power: 0.6, tap: false, down: false, side: 0 };
    const a = resolveShot(kind, kind === 'badminton' ? 'clear' : 'loop', g, 0.7, -40, null);
    const b = resolveShot(kind, kind === 'badminton' ? 'clear' : 'loop', g, 0.7, -40, null);
    assert.deepEqual(a, b);
    // Perfect timing lands where aimed; early goes long, late goes short.
    const shot = kind === 'badminton' ? 'drive' : 'loop';
    const perfect = resolveShot(kind, shot, g, 1, 0, null);
    const early = resolveShot(kind, shot, g, 0.5, -50, null);
    const late = resolveShot(kind, shot, g, 0.5, 50, null);
    assert.ok(early.y > perfect.y && late.y < perfect.y);
    assert.equal(perfect.fault, null);
    // Same match, same moves: identical states.
    const run = () => { let s = start({}, 9); s = serve(s, { ax: 0.3 }); s = answer(s, { ax: -0.4, depth: 0.6 }, -30); return answer(s, { tap: true }, 20); };
    assert.deepEqual(run(), run());
    // Windows: a ball far from the receiver gives less time; never below the minimum.
    const near = windowMs(kind, shot, { x: 0, y: 0.6 }, { x: 0, y: 0.6 });
    const far = windowMs(kind, shot, { x: 0.95, y: 0.95 }, { x: -0.6, y: 0.5 });
    assert.ok(far < near);
    assert.ok(far >= 85);
    assert.equal(timing(1000, 1000, 100).q, 1);
    assert.equal(timing(1101, 1000, 100), null);
  });

  test(`${id}: shot types follow the gesture and the incoming ball`, () => {
    if (kind === 'badminton') {
      assert.equal(classify(kind, null, { tap: true }), 'serveLow');
      assert.equal(classify(kind, null, { tap: false }), 'serveHigh');
      const high = { to: { x: 0, y: 0.9 }, high: true };
      const short = { to: { x: 0, y: 0.2 }, high: false };
      assert.equal(classify(kind, high, { power: 0.9, depth: 0.5 }), 'smash');
      assert.equal(classify(kind, high, { power: 0.4, depth: 0.9 }), 'clear');
      assert.equal(classify(kind, high, { tap: true, power: 0.2 }), 'drop');
      assert.equal(classify(kind, short, { tap: true }), 'net');
      assert.equal(classify(kind, short, { power: 0.9, depth: 0.9 }), 'lift');
      assert.equal(classify(kind, { to: { x: 0, y: 0.7 }, high: false }, { power: 0.9, depth: 0.3 }), 'drive');
    } else {
      assert.equal(classify(kind, null, { tap: true }), 'serveShort');
      assert.equal(classify(kind, null, {}), 'serveLong');
      const high = { to: { x: 0, y: 0.6 }, high: true };
      assert.equal(classify(kind, high, { power: 0.9 }), 'smash');
      assert.equal(classify(kind, { ...high, high: false }, { power: 0.9 }), 'loop');
      assert.equal(classify(kind, high, { tap: true }), 'push');
      assert.equal(classify(kind, high, { down: true, power: 0.5 }), 'chop');
      // Pushing a topspin ball floats it up and long.
      const g = { ax: 0, depth: 0.5, power: 0.4, side: 0 };
      assert.ok(resolveShot(kind, 'push', g, 1, 0, 'top').y > resolveShot(kind, 'push', g, 1, 0, 'back').y);
      assert.equal(resolveShot(kind, 'push', g, 1, 0, 'top').high, true);
    }
  });

  test(`${id}: validate rejects malformed and out-of-turn moves`, () => {
    let s = start();
    const rx = s.server === 'a' ? 'b' : 'a';
    assert.equal(rules.validate(s, rx, hit()), 'not-your-turn');
    assert.equal(rules.validate(s, 'zz', hit()), 'not-a-player');
    for (const m of [null, 5, 'x', [], { type: 'x' }, hit({ ax: 2 }), hit({ power: -1 }), hit({ depth: NaN }), hit({ ax: '0' }), hit({ tap: 1 }), hit({ side: 3 }), hit({ down: 'y' })]) {
      assert.notEqual(rules.validate(s, s.server, m), null, JSON.stringify(m));
    }
    assert.equal(rules.validate(s, s.server, { type: 'leave', offset: 10 }), 'bad-move');
    s = serve(s);
    const b = s.ball;
    assert.equal(rules.validate(s, b.recv, hit()), 'bad-offset');
    assert.equal(rules.validate(s, b.recv, hit({ offset: 1.5 })), 'bad-offset');
    assert.equal(rules.validate(s, b.recv, hit({ offset: -1 })), 'bad-offset');
    assert.equal(rules.validate(s, b.recv, hit({ offset: 999999 })), 'bad-offset');
    assert.equal(rules.validate(s, b.by, hit({ offset: b.T })), 'not-your-turn');
    s = losePoint(s);
    assert.equal(s.phase, 'serve');
  });

  test(`${id}: timing window decides the hit; tampered offsets are refused`, () => {
    let s = serve(start());
    const b = s.ball;
    const hitter = b.by;
    // Inside the window: a return, now the other side receives.
    const ok = answer(s);
    assert.equal(ok.phase, 'rally');
    assert.equal(ok.ball.recv, hitter);
    assert.equal(ok.ball.q, 1);
    // Outside the window: a whiff, point to the hitter.
    const whiff = rules.apply(s, b.recv, hit({ offset: b.T + b.W + 1 }), { now: b.at + b.T + b.W + 100 });
    assert.equal(whiff.phase, 'point');
    assert.equal(whiff.point.winner, hitter);
    assert.equal(whiff.point.reason, 'miss');
    // Forged: claims a perfect offset that is larger than the time since the hit (a client that
    // answers before it could have seen the flight). Lost point, flagged.
    const forged = rules.apply(s, b.recv, hit({ offset: b.T }), { now: b.at + b.T - 300 });
    assert.equal(forged.phase, 'point');
    assert.equal(forged.point.winner, hitter);
    assert.equal(forged.point.reason, 'forged');
    // Within the clock slack it is accepted.
    const edge = rules.apply(s, b.recv, hit({ offset: b.T }), { now: b.at + b.T - SLACK_MS + 1 });
    assert.equal(edge.phase, 'rally');
    // Arriving after the deadline: counted as no answer.
    const late = rules.apply(s, b.recv, hit({ offset: b.T }), { now: b.at + b.T + b.W + LAG_MS + SLACK_MS + 10 });
    assert.equal(late.phase, 'point');
    assert.equal(late.point.reason, 'late');
    // Network delay does not matter: the same offset gives the same shot whenever it arrives.
    const slow = rules.apply(s, b.recv, hit({ offset: b.T }), { now: b.at + b.T + 1200 });
    assert.deepEqual({ ...slow.ball, at: 0 }, { ...ok.ball, at: 0 });
  });

  test(`${id}: out balls, leaving and the net`, () => {
    let s = serve(start());
    // Aim deep and swing very early: long.
    const b = s.ball;
    const mv = hit({ ax: 0, depth: 1, power: 1, offset: b.T - Math.floor(b.W * 0.9) });
    const out = rules.apply(s, b.recv, mv, { now: b.at + b.T });
    assert.equal(out.phase, 'rally');
    assert.equal(out.ball.fault, 'long');
    // Leaving an out ball wins the point; so does a whiff at it.
    const left = rules.apply(out, out.ball.recv, { type: 'leave', offset: 100 }, { now: out.ball.at + 200 });
    assert.equal(left.point.winner, out.ball.recv);
    assert.equal(left.point.reason, 'long');
    // Its pause starts only after the ball has landed.
    assert.ok(left.until >= out.ball.at + out.ball.T);
    // Late and short: into the net, the point ends at once.
    const netMove = kind === 'badminton' ? { tap: true, depth: 0, power: 0.2 } : { depth: 0, power: 1 };
    const net = rules.apply(s, b.recv, hit({ ...netMove, offset: b.T + Math.floor(b.W * 0.95) }), { now: b.at + b.T + b.W });
    assert.equal(net.phase, 'point');
    assert.equal(net.point.reason, 'net');
    assert.equal(net.point.winner, b.by);
    // No answer by the deadline: a miss for an in ball.
    const dl = rules.deadline(s);
    assert.equal(dl, b.at + b.T + b.W + LAG_MS);
    const miss = rules.onDeadline(s, { now: dl });
    assert.equal(miss.point.winner, b.by);
    assert.deepEqual(rules.actors(miss), []);
  });

  test(`${id}: serve rules`, () => {
    let s = start({}, 5);
    if (kind === 'badminton') {
      // Even score: right court, diagonal landing whatever the aim.
      for (const ax of [-1, -0.3, 0, 0.6, 1]) {
        const n = rules.apply(s, s.server, hit({ ax }), { now: T0 });
        const c = serveCourt(s);
        assert.equal(Math.sign(n.ball.to.x), -c, `aim ${ax}`);
        assert.equal(n.ball.fault, null);
        assert.ok(n.ball.to.y >= 0.3);
      }
      // Rally winner serves; odd score serves from the left.
      const first = s.server;
      s = losePoint(serve(s)); // receiver left an in ball: server wins
      assert.equal(s.server, first);
      assert.equal(s.score[first], 1);
      assert.equal(serveCourt(s), -1 * (first === 'a' ? 1 : -1));
      const rx = first === 'a' ? 'b' : 'a';
      // Receiver wins a rally: service passes.
      s = serve(s);
      s = rules.apply(s, s.ball.recv, hit({ offset: s.ball.T }), { now: s.ball.at + s.ball.T + 10 });
      s = losePoint(s);
      assert.equal(s.server, rx);
    } else {
      // Two serves each, then one each from 10-10.
      assert.equal(ttServer('a', 'b', 0, 0, 11), 'a');
      assert.equal(ttServer('a', 'b', 1, 0, 11), 'a');
      assert.equal(ttServer('a', 'b', 1, 1, 11), 'b');
      assert.equal(ttServer('a', 'b', 2, 1, 11), 'b');
      assert.equal(ttServer('a', 'b', 2, 2, 11), 'a');
      assert.equal(ttServer('a', 'b', 10, 10, 11), 'a');
      assert.equal(ttServer('a', 'b', 11, 10, 11), 'b');
      assert.equal(ttServer('a', 'b', 11, 11, 11), 'a');
      const first = s.server;
      s = losePoint(serve(s));
      assert.equal(s.server, first);
      s = losePoint(serve(s));
      assert.notEqual(s.server, first);
    }
    // No serve in time: a safe serve is made for you.
    const t = start();
    const auto = rules.onDeadline(t, { now: T0 + SERVE_MS });
    assert.equal(auto.phase, 'rally');
    assert.equal(auto.auto, t.server);
    assert.equal(auto.ball.by, t.server);
  });

  test(`${id}: game scoring, deuce, cap and match length`, () => {
    // Drive scores directly with the server winning every point.
    const playTo = (opts, seed, winnerPattern) => {
      let s = start(opts, seed);
      let guard = 0;
      while (s.phase !== 'over' && guard++ < 500) {
        s = serve(s);
        const want = winnerPattern(s);
        const b = s.ball;
        if (want === b.by) s = losePoint(s);
        else {
          s = rules.apply(s, b.recv, hit({ offset: b.T }), { now: b.at + b.T + 10 });
          s = losePoint(s);
        }
      }
      return s;
    };
    const points = kind === 'badminton' ? 21 : 11;
    const single = kind === 'badminton' ? { games: 1 } : { games: 1 };
    // a always wins: points-0.
    let s = playTo(single, 2, () => 'a');
    assert.equal(s.phase, 'over');
    assert.deepEqual(rules.result(s).winners, ['a']);
    assert.equal(s.gameScores[0].a, points);
    assert.equal(s.gameScores[0].b, 0);
    // Alternate points: deuce goes on past points-1 all until a two-point lead or the cap.
    let k = 0;
    s = playTo(single, 4, (st) => {
      const tot = st.score.a + st.score.b;
      if (tot < 2 * (points - 1)) return tot % 2 ? 'a' : 'b';
      return (k++ % 2 === 0 && tot < 2 * (points - 1) + 6) ? 'b' : (tot >= 2 * (points - 1) + 6 ? 'a' : 'a');
    });
    const gs = s.gameScores[0];
    assert.ok(Math.abs(gs.a - gs.b) >= 2 || Math.max(gs.a, gs.b) === (kind === 'badminton' ? 30 : 15));
    assert.ok(Math.max(gs.a, gs.b) > points, `deuce game ${JSON.stringify(gs)}`);
    if (kind === 'badminton') {
      // Cap: at 29-29 the next point wins 30-29.
      let alt = 0;
      s = playTo({ games: 1 }, 6, (st) => (st.score.a + st.score.b < 58 ? (alt++ % 2 ? 'a' : 'b') : 'b'));
      const g = s.gameScores[0];
      assert.equal(Math.max(g.a, g.b), 30);
      assert.equal(Math.abs(g.a - g.b), 1);
      // 11 and 15 point options.
      assert.equal(playTo({ points: 11, games: 1 }, 2, () => 'b').gameScores[0].b, 11);
      assert.equal(playTo({ points: 15, games: 1 }, 2, () => 'b').gameScores[0].b, 15);
      // Best of 3.
      s = playTo({ points: 11, games: 3 }, 2, (st) => (st.gameNo === 2 ? 'a' : 'b'));
      assert.equal(s.games.b, 2);
      assert.equal(s.games.a, 1);
      assert.equal(s.gameScores.length, 3);
      assert.deepEqual(rules.result(s).scores, { a: 1, b: 2 });
    } else {
      // Best of 5 needs three games; the first server alternates by game.
      let firsts = [];
      s = start({ games: 5 }, 8);
      let lastGame = 0;
      while (s.phase !== 'over') {
        if (s.gameNo !== lastGame) { firsts.push(s.server); lastGame = s.gameNo; }
        s = losePoint(serve(s));
      }
      assert.equal(Math.max(s.games.a, s.games.b), 3);
      for (let i = 1; i < firsts.length; i++) assert.notEqual(firsts[i], firsts[i - 1]);
    }
  });

  test(`${id}: leaving and idling`, () => {
    let s = serve(start());
    const gone = s.ball.recv;
    const n = rules.removePlayer(s, gone, { now: T0 + 2000 });
    assert.equal(n.phase, 'over');
    assert.deepEqual(rules.result(n).winners, [s.ball.by]);
    assert.equal(rules.result(n).reason, 'left');
    assert.equal(rules.validate(n, s.ball.by, hit({ offset: 10 })), 'game-over');
    // A player who never answers forfeits after a few timeouts in a row.
    s = start();
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 200) {
      const dl = rules.deadline(s);
      s = rules.onDeadline(s, { now: dl });
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.endedBy, 'idle');
    assert.ok(guard <= 4 * IDLE_FORFEIT + 4);
  });

  test(`${id}: bots play legal, fast and in order of strength`, () => {
    const t0 = performance.now();
    let calls = 0;
    const timed = (d) => (v, idd, rng) => { const a = performance.now(); const o = botMove(v, idd, d, rng); calls++; assert.ok(performance.now() - a < 100); return o; };
    const N = 40;
    let hardWins = 0, randWins = 0;
    for (let i = 0; i < N; i++) {
      const swap = i % 2 === 1;
      const m = playMatch(rules, swap ? { b: timed('easy'), a: timed('hard') } : { a: timed('hard'), b: timed('easy') }, { seed: 10 + i, options: { points: 11, games: 1 } });
      if (m.result.winners[0] === 'a') hardWins++;
      const r = playMatch(rules, { a: timed('hard'), b: (v, idd, rng) => randomMove(kind, v, idd, rng) }, { seed: 500 + i, options: { points: 11, games: 1 } });
      if (r.result.winners[0] === 'a') randWins++;
    }
    assert.ok(hardWins / N >= 0.8, `hard vs easy ${hardWins}/${N}`);
    assert.ok(randWins / N >= 0.85, `hard vs random ${randWins}/${N}`);
    assert.ok(policy && policy.weights && Object.keys(policy.weights).length > 0, 'trained policy present');
    assert.ok(JSON.stringify(policy).length < 60000);
    assert.ok(calls > 0 && performance.now() - t0 < 60000);
    // Bot moves only when it is its turn; none during the pause.
    const s = start();
    const rx = s.server === 'a' ? 'b' : 'a';
    assert.equal(botMove(s, rx, 'hard', mkRng(1)).move, null);
    const b = botMove(s, s.server, 'hard', mkRng(1));
    assert.equal(rules.validate(s, s.server, b.move), null);
  });
}
