import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import rules, {
  makeDelivery, resolveBall, hitsStumps, LEAD_MS, MAX_LATE_MS, BOWL_MS, RESULT_MS, BREAK_MS, BAT_SLACK_MS, EDGE_MS, timingOf,
} from './index.js';
import { botMove, classOf, N_CLASS, BAT_ACTIONS, BOWL_ACTIONS } from './bot.js';

const mk = (s = 1) => { let x = s >>> 0; return () => { x = (x + 0x6D2B79F5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const start = (options = {}, seed = 1) => rules.setup({ players: ['a', 'b'], options, rng: mk(seed), now: 1000 });
const ctx = (seed = 9) => ({ rng: mk(seed), now: 2000 });
const go = (s, id, move, seed) => { assert.equal(rules.validate(s, id, move), null, `${id} ${JSON.stringify(move)} in ${s.phase}`); return rules.apply(s, id, move, ctx(seed)); };
const bowlMove = (o = {}) => ({ type: 'bowl', kind: 'pace', line: 0, length: 0.5, speed: 0.5, meter: 0.5, ...o });
const batMove = (o = {}) => ({ type: 'bat', shot: 'play', t: 2000, dir: 0, power: 0.8, loft: false, run: false, ...o });
const bowler = s => s.innings[s.inn].bowl;
const batter = s => s.innings[s.inn].bat;
// A delivery that is not a wide (searches seeds; the scatter is seeded).
function bowlLegal(s, o = {}) {
  for (let seed = 1; seed < 400; seed++) {
    const n = go(s, bowler(s), bowlMove(o), seed);
    if (n.phase === 'bat') return n;
  }
  throw new Error('no legal delivery');
}
const ball = (o = {}) => ({ kind: 'pace', speed: 0.5, kmh: 134, line: 0, pitch: 5, dev: 0, x: 0, h: 0.5, travel: 950, arrive: LEAD_MS + 950, wide: false, noBall: false, acc: 1, fullToss: false, ...o });

test('options fall back to defaults and are clamped to the menu', () => {
  const s = start({ overs: 99, wickets: 'x' });
  assert.equal(s.overs, 2);
  assert.equal(s.wickets, 3);
  const t = start({ overs: 5, wickets: 10 });
  assert.equal(t.overs, 5);
  assert.equal(t.wickets, 10);
  assert.throws(() => rules.setup({ players: ['a'], options: {}, rng: mk(1), now: 0 }));
});

test('the bowler moves first, then the batter; the intent is never in any view', () => {
  let s = start();
  assert.deepEqual(rules.actors(s), [bowler(s)]);
  assert.equal(rules.validate(s, batter(s), batMove()), 'not-batting');
  assert.equal(rules.validate(s, batter(s), bowlMove()), 'not-your-turn');
  assert.equal(rules.view(s, batter(s)).ball, null);
  s = bowlLegal(s, { line: 0.33, length: 0.61 });
  assert.deepEqual(rules.actors(s), [batter(s)]);
  for (const who of ['a', 'b', null]) {
    const v = JSON.stringify(rules.view(s, who));
    assert.ok(!v.includes('0.61') && !v.includes('meter'), 'intent leaked');
    assert.ok(rules.view(s, who).ball.arrive > LEAD_MS);
  }
  assert.equal(s.deadlineAt, 2000 + s.ball.arrive + MAX_LATE_MS + BAT_SLACK_MS);
});

test('hostile moves are refused', () => {
  const s = start();
  const bad = [null, 1, 'x', [], {}, { type: 'bowl' }, bowlMove({ kind: 'beamer' }), bowlMove({ line: 2 }), bowlMove({ length: -0.1 }),
    bowlMove({ speed: NaN }), bowlMove({ meter: '0.5' }), { ...bowlMove(), extra: 1 }];
  for (const m of bad) assert.ok(rules.validate(s, bowler(s), m), JSON.stringify(m));
  assert.equal(rules.validate(s, 'z', bowlMove()), 'not-a-player');
  const b = bowlLegal(s);
  const id = batter(b);
  for (const m of [batMove({ dir: 1.5 }), batMove({ power: 2 }), batMove({ loft: 1 }), batMove({ shot: 'slog' }), batMove({ t: Infinity }), { ...batMove(), x: 1 }]) {
    assert.ok(rules.validate(b, id, m), JSON.stringify(m));
  }
});

test('swing times outside the batting window are rejected', () => {
  const s = bowlLegal(start());
  const id = batter(s);
  const T = s.ball.arrive;
  assert.equal(rules.validate(s, id, batMove({ t: -1 })), 'bad-timing');
  assert.equal(rules.validate(s, id, batMove({ t: T + MAX_LATE_MS + 1 })), 'bad-timing');
  assert.equal(rules.validate(s, id, batMove({ t: T + MAX_LATE_MS })), null);
  assert.equal(rules.validate(s, id, batMove({ t: 0 })), null);
});

test('same delivery, same input, same seed: same outcome', () => {
  const b = makeDelivery({ kind: 'pace', line: -0.2, length: 0.4, speed: 0.7, meter: 0.55 }, mk(4));
  assert.deepEqual(b, makeDelivery({ kind: 'pace', line: -0.2, length: 0.4, speed: 0.7, meter: 0.55 }, mk(4)));
  for (let seed = 1; seed < 30; seed++) {
    const input = { shot: 'play', t: b.arrive + seed * 3 - 40, dir: 0.3, power: 0.9, loft: seed % 2 === 0, run: seed % 3 === 0 };
    assert.deepEqual(resolveBall(b, input, mk(seed)), resolveBall(b, input, mk(seed)));
  }
  const run = () => { let s = start({}, 4); const r = mk(5); while (s.phase !== 'over') s = rules.onDeadline(s, { rng: r, now: 0 }); return s; };
  assert.deepEqual(run(), run());
});

test('timing windows: perfect, early, late, edges and misses', () => {
  assert.equal(timingOf(0), 'perfect');
  assert.equal(timingOf(-70), 'early');
  assert.equal(timingOf(70), 'late');
  assert.equal(timingOf(150), 'veryLate');
  assert.equal(timingOf(EDGE_MS + 1), 'miss');
  // Early sends the ball to the leg side, late to the off side, for the same swipe.
  let early = 0, late = 0;
  for (let seed = 1; seed < 60; seed++) {
    early += resolveBall(ball(), { shot: 'play', t: ball().arrive - 80, dir: 0, power: 0.7, loft: false, run: false }, mk(seed)).ang;
    late += resolveBall(ball(), { shot: 'play', t: ball().arrive + 80, dir: 0, power: 0.7, loft: false, run: false }, mk(seed)).ang;
  }
  assert.ok(early > 0 && late < 0, `early ${early} late ${late}`);
});

test('dismissals: bowled, LBW (with the outside-leg rule), caught, run out', () => {
  const straightFull = ball({ pitch: 1.5, h: 0.2 });
  assert.ok(hitsStumps(straightFull));
  assert.equal(resolveBall(straightFull, { shot: 'leave', t: 0, dir: 0, power: 0, loft: false, run: false }, mk(1)).result, 'bowled');
  assert.equal(resolveBall(straightFull, { shot: 'play', t: straightFull.arrive + 400, dir: 0, power: 1, loft: false, run: false }, mk(1)).result, 'bowled');
  const goodLength = ball({ pitch: 5, h: 0.5 });
  assert.equal(resolveBall(goodLength, { shot: 'play', t: goodLength.arrive - 400, dir: 0, power: 1, loft: true, run: false }, mk(1)).result, 'lbw');
  const pitchedOutsideLeg = ball({ kind: 'spin', line: 0.4, dev: -0.4, x: 0, pitch: 5, h: 0.5 });
  assert.equal(resolveBall(pitchedOutsideLeg, { shot: 'play', t: pitchedOutsideLeg.arrive - 400, dir: 0, power: 1, loft: false, run: false }, mk(1)).result, 'dot');
  const wide = ball({ x: -0.6 });
  assert.equal(resolveBall(wide, { shot: 'leave', t: 0, dir: 0, power: 0, loft: false, run: false }, mk(1)).result, 'dot');
  const found = new Set();
  for (let seed = 1; seed < 600 && found.size < 2; seed++) {
    const o = resolveBall(ball(), { shot: 'play', t: ball().arrive + (seed % 7) * 20 - 60, dir: (seed % 5) / 2 - 1, power: 0.75, loft: seed % 2 === 0, run: true }, mk(seed));
    if (o.result === 'caught' || o.result === 'runout') {
      found.add(o.result);
      assert.ok(o.wicket);
      if (o.result === 'caught') assert.ok(o.fielder >= 0 && o.land);
    }
  }
  assert.deepEqual([...found].sort(), ['caught', 'runout']);
});

test('boundaries: fours and sixes happen from good contact', () => {
  const seen = new Set();
  for (let seed = 1; seed < 300; seed++) {
    const o = resolveBall(ball({ pitch: 3, h: 0.3, speed: 0.9 }), { shot: 'play', t: ball().arrive, dir: (seed % 9) / 4 - 1, power: 1, loft: seed % 2 === 0, run: false }, mk(seed));
    seen.add(o.result);
  }
  assert.ok(seen.has('four') && seen.has('six'), [...seen].join());
});

test('no-ball: one extra, cannot be out except run out, free hit next, ball rebowled', () => {
  const nb = ball({ pitch: 1.5, h: 0.2, noBall: true });
  assert.equal(resolveBall(nb, { shot: 'leave', t: 0, dir: 0, power: 0, loft: false, run: false }, mk(1)).result, 'dot');
  // Through the rules: find a no-ball seed.
  let s = start({ overs: 1 });
  let n = null;
  for (let seed = 1; seed < 3000 && !n; seed++) {
    const x = rules.apply(s, bowler(s), bowlMove({ meter: 0, speed: 1 }), ctx(seed));
    if (x.phase === 'bat' && x.ball.noBall) n = x;
  }
  assert.ok(n, 'a no-ball was bowled');
  n = go(n, batter(n), batMove({ shot: 'leave', t: 10 }));
  const inn = n.innings[0];
  assert.equal(inn.runs, 1);
  assert.equal(inn.extras, 1);
  assert.equal(inn.legal, 0);
  assert.equal(inn.wkts, 0);
  assert.equal(n.freeHit, true);
  assert.match(inn.balls[0].c, /^nb/);
  // The free hit: on the stumps and missed, still not out.
  const fh = resolveBall(ball({ pitch: 1.5, h: 0.2 }), { shot: 'leave', t: 0, dir: 0, power: 0, loft: false, run: false }, mk(1), true);
  assert.equal(fh.result, 'dot');
});

test('wide: one extra, not a legal ball, no batting needed', () => {
  let s = start({ overs: 1 });
  let w = null;
  for (let seed = 1; seed < 2000 && !w; seed++) {
    const x = rules.apply(s, bowler(s), bowlMove({ line: -1, meter: 0 }), ctx(seed));
    if (x.phase === 'result' && x.last.wide) w = x;
  }
  assert.ok(w, 'a wide was bowled');
  assert.equal(w.innings[0].runs, 1);
  assert.equal(w.innings[0].legal, 0);
  assert.equal(w.innings[0].balls[0].c, 'wd');
  assert.equal(w.deadlineAt, 2000 + RESULT_MS);
});

test('innings break, chase to the target ends the match early', () => {
  let s = start({ overs: 1, wickets: 1 });
  // Six legal balls, each defended by timeout: the first innings ends on balls.
  let r = mk(3);
  while (s.inn === 0 && s.phase !== 'break') s = rules.onDeadline(s, { rng: r, now: 5000 });
  assert.equal(s.phase, 'break');
  assert.equal(s.deadlineAt, 5000 + BREAK_MS);
  assert.equal(s.target, s.innings[0].runs + 1);
  const firstBat = s.innings[0].bat;
  s = rules.onDeadline(s, { rng: r, now: 6000 });
  assert.equal(s.inn, 1);
  assert.equal(batter(s), s.innings[0].bowl);
  assert.equal(rules.view(s, 'a').target, s.target);
  // Chase: fake a big score so the next scoring ball wins.
  s = { ...s, innings: [s.innings[0], { ...s.innings[1], runs: s.target - 1 }] };
  let won = null;
  for (let seed = 1; seed < 400 && !won; seed++) {
    let x = bowlLegal(s, { kind: 'pace', length: 0.3 });
    x = rules.apply(x, batter(x), batMove({ t: x.ball.arrive, dir: -0.45, power: 1, loft: false }), ctx(seed));
    if (x.innings[1].runs >= s.target) won = rules.onDeadline(x, ctx());
  }
  assert.ok(won);
  assert.equal(won.phase, 'over');
  assert.deepEqual(rules.result(won).winners, [batter(s)]);
  assert.notEqual(batter(s), firstBat);
});

test('all out ends an innings; equal scores tie', () => {
  let s = start({ overs: 5, wickets: 1 });
  // A straight full ball left alone is bowled.
  s = go(s, bowler(s), bowlMove({ kind: 'yorker', line: 0, meter: 0.5 }), 1);
  if (s.phase === 'bat') s = go(s, batter(s), batMove({ shot: 'leave', t: 5 }));
  s = rules.onDeadline(s, ctx());
  // Either bowled (break) or not on the stumps this time; force a deterministic all-out otherwise.
  if (s.phase !== 'break') { s = { ...s, phase: 'result', innings: [{ ...s.innings[0], wkts: 1 }] }; s = rules.onDeadline(s, ctx()); }
  assert.equal(s.phase, 'break');
  const tie = { ...s, inn: 1, phase: 'result', target: s.innings[0].runs + 1, innings: [s.innings[0], { bat: s.innings[0].bowl, bowl: s.innings[0].bat, runs: s.innings[0].runs, wkts: 1, legal: 3, extras: 0, fours: 0, sixes: 0, balls: [] }] };
  const end = rules.onDeadline(tie, ctx());
  assert.equal(end.phase, 'over');
  assert.equal(rules.result(end).draw, true);
});

test('timeouts: auto-bowl and an on-time defensive block play a whole match', () => {
  for (let seed = 1; seed <= 25; seed++) {
    let s = start({ overs: 2, wickets: 3 }, seed);
    const r = mk(seed);
    let guard = 0;
    let blocks = 0;
    while (s.phase !== 'over') {
      const before = s.phase;
      s = rules.onDeadline(s, { rng: r, now: guard });
      if (before === 'bat') { blocks++; assert.equal(s.last.auto, true); }
      assert.ok((guard += 1) < 400);
    }
    assert.ok(blocks > 0);
    assert.ok(rules.result(s));
  }
  const s = start();
  assert.equal(s.deadlineAt, 1000 + BOWL_MS);
});

test('a player leaving mid-innings hands the match to the other', () => {
  for (const s of [start(), bowlLegal(start())]) {
    const out = rules.removePlayer(s, 'a', ctx());
    assert.deepEqual(rules.result(out).winners, ['b']);
    assert.equal(rules.validate(out, 'b', bowlMove()), 'game-over');
    assert.equal(rules.deadline(out), null);
  }
  assert.equal(rules.removePlayer(start(), 'zz', ctx()).phase, 'bowl');
});

test('state and view are plain JSON', () => {
  let s = bowlLegal(start());
  s = go(s, batter(s), batMove({ t: s.ball.arrive }));
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  assert.deepEqual(JSON.parse(JSON.stringify(rules.view(s, 'a'))), rules.view(s, 'a'));
});

test('bot: legal moves at every level, fast, only from its own view', () => {
  for (const lv of ['easy', 'medium', 'hard']) {
    let s = start({ overs: 1, wickets: 3 }, 7);
    const r = mk(11);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 300) {
      const acts = rules.actors(s);
      if (!acts.length) { s = rules.onDeadline(s, { rng: r, now: 0 }); continue; }
      const id = acts[0];
      const t0 = performance.now();
      const out = botMove(rules.view(s, id), id, lv, r);
      assert.ok(performance.now() - t0 < 100);
      assert.equal(rules.validate(s, id, out.move), null, JSON.stringify(out.move));
      if (s.phase === 'bat') assert.ok(out.thinkMs >= s.ball.arrive);
      s = rules.apply(s, id, out.move, { rng: r, now: 0 });
    }
    assert.equal(s.phase, 'over');
  }
  assert.equal(botMove(rules.view(start(), 'a'), 'zz', 'hard', mk(1)), null);
});

test('policy: small, complete and better than easy', async () => {
  const raw = fs.readFileSync(new URL('./policy.json', import.meta.url));
  assert.ok(raw.length < 60 * 1024);
  const p = JSON.parse(raw);
  assert.equal(p.bat.length, 3);
  for (const row of p.bat) { assert.equal(row.length, N_CLASS); for (const a of row) assert.ok(a >= 0 && a < BAT_ACTIONS.length); }
  for (const row of p.bowl) assert.equal(row.length, BOWL_ACTIONS.length);
  assert.ok(classOf(ball()) >= 0 && classOf(ball()) < N_CLASS);
  const { winRate } = await import('../../tools/train-cricket.mjs?lib');
  const r = winRate('hard', 'easy', 40);
  assert.ok(r.win > 0.75, `hard beat easy ${r.win}`);
});
