import test from 'node:test';
import assert from 'node:assert/strict';
import game, { resolveShot } from './index.js';
import { simulate, openingPieces, dirFromDeg, strikerFits, STRIKER, STEP_CAP, POCKETS, COIN_R } from './physics.js';
import { botMove, chooseShot, stateFromView } from './bot.js';

function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shot = (x, angle, power) => ({ type: 'shoot', x, angle, power });
const fresh = (opts = {}) => game.setup({ players: ['A', 'B'], options: opts, now: 0 });
const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };

// A custom layout: every piece pocketed except the listed ones.
function layout(base, onBoard) {
  const s = JSON.parse(JSON.stringify(base));
  s.pieces.forEach((p) => { p.p = true; p.x = null; p.y = null; });
  for (const [i, x, y] of onBoard) Object.assign(s.pieces[i], { p: false, x, y });
  return s;
}
test('setup: opening layout, options, and rejects bad options', () => {
  const s = fresh();
  assert.equal(s.pieces.length, 19);
  assert.equal(s.pieces.filter((p) => p.c === 'w').length, 9);
  assert.equal(s.pieces.filter((p) => p.c === 'b').length, 9);
  assert.equal(s.pieces[18].c, 'q');
  assert.deepEqual([s.pieces[18].x, s.pieces[18].y], [0.5, 0.5]);
  for (let i = 0; i < 19; i++) for (let j = i + 1; j < 19; j++) {
    const a = s.pieces[i], b = s.pieces[j];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * COIN_R, 'no overlap');
  }
  assert.equal(s.turn, 'A');
  assert.deepEqual(s.options, { match: 'single', shotTime: 30 });
  assert.throws(() => fresh({ match: 'race9' }));
  assert.throws(() => fresh({ shotTime: 25 }));
  assert.throws(() => game.setup({ players: ['A', 'A'], options: {} }));
  assert.equal(game.deadline(s), 30000);
});

test('direction polynomial matches cos/sin closely', () => {
  for (let a = 0; a <= 360; a += 0.7) {
    const [c, s] = dirFromDeg(a);
    assert.ok(Math.abs(c - Math.cos(a * Math.PI / 180)) < 2e-9);
    assert.ok(Math.abs(s - Math.sin(a * Math.PI / 180)) < 2e-9);
  }
});

test('determinism: same shot gives identical frames and state, across a JSON round trip', () => {
  const s = fresh();
  const a = game.apply(s, 'A', shot(0.5, 90, 1), { now: 0 });
  const b = game.apply(JSON.parse(JSON.stringify(s)), 'A', shot(0.5, 90, 1), { now: 0 });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  // continue from a round-tripped state
  const a2 = JSON.parse(JSON.stringify(a));
  const t = a.turn;
  const m = shot(0.31, 77.3, 0.66);
  assert.equal(JSON.stringify(game.apply(a, t, m, { now: 5 })), JSON.stringify(game.apply(a2, t, m, { now: 5 })));
  assert.ok(a.lastShot.frames.length > 10);
});

test('physics: energy falls to rest within the step cap, pieces stay on the board', () => {
  const rng = mulberry(7);
  for (let k = 0; k < 40; k++) {
    const r = simulate(openingPieces(), k % 2, rng(), 20 + rng() * 140, 0.2 + rng() * 0.8, { frames: true });
    assert.ok(r.steps < STEP_CAP, `rests (steps ${r.steps})`);
    for (const p of r.pos) if (p) assert.ok(p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1);
  }
  // kinetic energy never grows between recorded frames for a single sliding striker
  const r = simulate([], 0, 0.5, 90, 0.5, { frames: true });
  let last = Infinity;
  let prev = null;
  for (const f of r.frames) {
    const i = f.indexOf(STRIKER);
    if (i < 0 || f[i + 1] === -1) continue;
    if (prev !== null) {
      const d = Math.abs(f[i + 2] - prev);
      assert.ok(d <= last + 1, 'speed does not increase');
      last = d;
    }
    prev = f[i + 2];
  }
});

test('pocketing your own piece keeps the turn, and counts', () => {
  const s0 = fresh();
  // white piece in line with a striker shot straight up at x = 0.2 (t = 0) towards the top-left pocket
  const s = layout(s0, [[0, 0.2, 0.3], [9, 0.7, 0.4], [10, 0.6, 0.4], [18, 0.5, 0.6], [1, 0.8, 0.5]]);
  // find a shot that pockets piece 0 only, by search (straight cut into the top-left pocket)
  let found = null;
  for (let a = 95; a <= 125 && !found; a += 0.1) {
    for (const p of [0.5, 0.6, 0.7, 0.8]) {
      const r = simulate(s.pieces, 0, 0, Math.round(a * 10) / 10, p);
      const ids = r.pocketed.map((e) => e.i);
      if (ids.length === 1 && ids[0] === 0) { found = shot(0, Math.round(a * 10) / 10, p); break; }
    }
  }
  assert.ok(found, 'a potting shot exists');
  const after = game.apply(s, 'A', found, { now: 0 });
  assert.equal(after.turn, 'A');
  assert.equal(game.view(after, 'A').pocketed.A, 8); // 7 already off the board + this one
  assert.equal(after.pieces[0].p, true);
});

// Build a state, then force outcomes by hand through resolveShot on crafted layouts.
function potOne(s, seat, idx) {
  // search a shot from seat that pockets exactly idx (and nothing else)
  for (let t = 0; t <= 1; t += 0.125) {
    if (!strikerFits(s.pieces, seat, t)) continue;
    for (let a = 1; a < 180; a += 0.5) {
      for (const p of [0.45, 0.7, 0.95]) {
        const r = simulate(s.pieces, seat, t, a, p);
        const ids = r.pocketed.map((e) => e.i);
        if (ids.length === 1 && ids[0] === idx) return shot(t, a, p);
      }
    }
  }
  return null;
}

test('pocketing the opponent piece counts for them and ends the turn', () => {
  const s = layout(fresh(), [[0, 0.5, 0.5], [9, 0.2, 0.3], [10, 0.7, 0.3], [1, 0.8, 0.6]]);
  const m = potOne(s, 0, 9);
  assert.ok(m);
  const after = game.apply(s, 'A', m, { now: 0 });
  assert.equal(after.turn, 'B');
  assert.equal(after.pieces[9].p, true);
});

test('foul: striker pocketed ends the turn and returns a piece', () => {
  const s = layout(fresh(), [[1, 0.5, 0.5], [9, 0.6, 0.3], [10, 0.7, 0.3], [18, 0.4, 0.4]]);
  // shoot the striker straight into the top-left pocket corner area: find a shot pocketing only the striker
  let m = null;
  for (let t = 0; t <= 1 && !m; t += 0.05) for (let a = 100; a < 150 && !m; a += 0.2) {
    const r = simulate(s.pieces, 0, t, a, 0.8);
    if (r.pocketed.length === 1 && r.pocketed[0].i === STRIKER) m = shot(Math.round(t * 1000) / 1000, Math.round(a * 10) / 10, 0.8);
  }
  assert.ok(m);
  const whiteOffBefore = s.pieces.filter((p) => p.c === 'w' && p.p).length;
  const after = game.apply(s, 'A', m, { now: 0 });
  assert.equal(after.lastShot.foul, true);
  assert.equal(after.turn, 'B');
  assert.equal(after.fouls.A, 1);
  assert.equal(after.pieces.filter((p) => p.c === 'w' && p.p).length, whiteOffBefore - 1, 'one pocketed piece comes back');
  assert.ok(after.lastShot.events.some((e) => e.type === 'foul'));
});

test('queen: pocketed alone becomes pending and keeps the turn; cover next shot; or it returns', () => {
  const s = layout(fresh(), [[18, 0.5, 0.5], [0, 0.3, 0.6], [1, 0.75, 0.6], [9, 0.6, 0.25], [10, 0.4, 0.25]]);
  const m = potOne(s, 0, 18);
  assert.ok(m, 'queen shot found');
  const a = game.apply(s, 'A', m, { now: 0 });
  assert.deepEqual(a.queen, { status: 'pending', by: 'A' });
  assert.equal(a.turn, 'A');
  // cover it
  const c = potOne(a, 0, 0) || potOne(a, 0, 1);
  assert.ok(c, 'cover shot found');
  const b = game.apply(a, 'A', c, { now: 0 });
  assert.deepEqual(b.queen, { status: 'covered', by: 'A' });
  assert.equal(b.turn, 'A');
  // miss the cover: a soft shot that pockets nothing
  const miss = game.apply(a, 'A', shot(0.5, 90, 0.05), { now: 0 });
  assert.equal(miss.lastShot.pocketed.length, 0);
  assert.deepEqual(miss.queen, { status: 'board', by: null });
  assert.equal(miss.pieces[18].p, false);
  assert.equal(miss.turn, 'B');
});

test('last piece cannot go in before the queen is covered; win after cover', () => {
  // white has one piece left, queen on the board
  const s = layout(fresh(), [[0, 0.3, 0.6], [18, 0.5, 0.5], [9, 0.7, 0.3]]);
  const m = potOne(s, 0, 0);
  assert.ok(m);
  const a = game.apply(s, 'A', m, { now: 0 });
  assert.equal(a.pieces[0].p, false, 'last piece returned');
  assert.ok(a.lastShot.events.some((e) => e.why === 'last-before-queen'));
  assert.equal(a.phase, 'play');
  // same with the queen already covered: A wins
  const s2 = JSON.parse(JSON.stringify(s));
  s2.pieces[18] = { c: 'q', p: true, x: null, y: null };
  s2.queen = { status: 'covered', by: 'A' };
  const b = game.apply(s2, 'A', m, { now: 0 });
  assert.equal(b.phase, 'over');
  assert.equal(b.winner, 'A');
  assert.deepEqual(game.result(b), { winners: ['A'], draw: false, scores: { A: 1, B: 0 } });
  assert.deepEqual(game.actors(b), []);
  assert.equal(game.deadline(b), null);
  assert.equal(game.validate(b, 'A', m), 'game-over');
});

test('race to 2 boards: board pause, next board, break alternates', () => {
  const s = layout(fresh({ match: 'race2' }), [[0, 0.3, 0.6], [9, 0.7, 0.3]]);
  s.pieces[18] = { c: 'q', p: true, x: null, y: null };
  s.queen = { status: 'covered', by: 'A' };
  const m = potOne(s, 0, 0);
  const a = game.apply(s, 'A', m, { now: 1000 });
  assert.equal(a.phase, 'between');
  assert.equal(a.boards.A, 1);
  assert.equal(game.validate(a, 'A', m), 'board-over');
  const b = game.onDeadline(a, { rng: () => 0.5, now: a.deadline });
  assert.equal(b.phase, 'play');
  assert.equal(b.boardNo, 2);
  assert.equal(b.turn, 'B', 'second board: B breaks');
  assert.equal(b.pieces.filter((p) => !p.p).length, 19);
});

test('timeouts play a gentle shot for the player and the game goes on', () => {
  const s = fresh({ shotTime: 20 });
  assert.equal(game.deadline(s), 20000);
  const a = game.onDeadline(s, { rng: mulberry(3), now: 20000 });
  assert.equal(a.timeouts.A, 1);
  assert.equal(a.lastShot.auto, true);
  assert.ok(a.lastShot.power <= 0.6 && a.lastShot.angle >= 60 && a.lastShot.angle <= 120);
  assert.ok(game.deadline(a) > 20000);
  // hostile rng
  const b = game.onDeadline(s, { rng: () => NaN, now: 1 });
  assert.equal(b.moves, 1);
});

test('hostile input is rejected', () => {
  const s = fresh();
  const bad = [
    null, 5, 'x', [], {}, { type: 'shoot' },
    shot(NaN, 90, 0.5), shot(Infinity, 90, 0.5), shot(0.5, -Infinity, 0.5), shot(0.5, 90, NaN),
    shot('0.5', 90, 0.5), { ...shot(0.5, 90, 0.5), extra: 1 }, { type: 'place', x: 0.5, angle: 90, power: 0.5 },
  ];
  for (const m of bad) assert.equal(game.validate(s, 'A', m), 'bad-move', JSON.stringify(m));
  assert.equal(game.validate(s, 'A', shot(-0.1, 90, 0.5)), 'bad-position');
  assert.equal(game.validate(s, 'A', shot(1.2, 90, 0.5)), 'bad-position');
  assert.equal(game.validate(s, 'A', shot(0.5, -10, 0.5)), 'bad-angle', 'backwards');
  assert.equal(game.validate(s, 'A', shot(0.5, 270, 0.5)), 'bad-angle', 'straight back');
  assert.equal(game.validate(s, 'A', shot(0.5, 90, 0)), 'bad-power');
  assert.equal(game.validate(s, 'A', shot(0.5, 90, 1.5)), 'bad-power');
  assert.equal(game.validate(s, 'B', shot(0.5, 90, 0.5)), 'not-your-turn');
  assert.equal(game.validate(s, 'Z', shot(0.5, 90, 0.5)), 'not-a-player');
  assert.throws(() => game.apply(s, 'B', shot(0.5, 90, 0.5)));
  // striker on top of a piece
  const t = layout(s, [[0, 0.5, 0.862], [9, 0.5, 0.2]]);
  assert.equal(game.validate(t, 'A', shot(0.5, 90, 0.5)), 'striker-blocked');
  assert.equal(game.validate(t, 'A', shot(0.0, 90, 0.5)), null);
  // quantisation: tiny jitter gives the identical result
  const a = game.apply(s, 'A', shot(0.5000001, 90.00001, 0.7000001));
  const b = game.apply(s, 'A', shot(0.5, 90, 0.7));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('removePlayer: the other player wins; purity of every entry point', () => {
  const s = deepFreeze(fresh());
  const r = game.removePlayer(s, 'A');
  assert.equal(r.winner, 'B');
  assert.equal(r.left, 'A');
  assert.equal(r.phase, 'over');
  assert.equal(game.removePlayer(s, 'nobody'), s);
  game.apply(s, 'A', shot(0.5, 90, 1));
  game.onDeadline(s, { rng: mulberry(1), now: 5 });
  resolveShot(s, 'A', shot(0.4, 80, 0.5));
  const v = game.view(s, 'A');
  v.pieces[0].x = 9;
  assert.notEqual(s.pieces[0].x, 9);
  assert.ok(v.geo && v.pieces.length === 19 && v.colors.A === 'w');
});

test('bot: legal moves, thinkMs range, hard pots often and beats medium, fast', () => {
  const rng = mulberry(11);
  let shots = 0, pots = 0, hardWins = 0, games = 0, maxMs = 0, totMs = 0, n = 0;
  for (let g = 0; g < 20; g++) {
    const ids = g % 2 ? ['M', 'H'] : ['H', 'M'];
    let s = game.setup({ players: ids, options: {}, now: 0 });
    let k = 0;
    while (s.phase !== 'over' && k < 200) {
      if (s.phase === 'between') { s = game.onDeadline(s, { rng, now: 0 }); continue; }
      const me = s.turn;
      const t0 = performance.now();
      const { move, thinkMs } = botMove(game.view(s, me), me, me === 'H' ? 'hard' : 'medium', rng);
      const dt = performance.now() - t0;
      maxMs = Math.max(maxMs, dt); totMs += dt; n++;
      assert.ok(thinkMs >= 900 && thinkMs <= 2000);
      assert.equal(game.validate(s, me, move), null);
      const col = s.players.indexOf(me) === 0 ? 'w' : 'b';
      s = game.apply(s, me, move, { now: 0 });
      k++;
      if (me === 'H') {
        shots++;
        if (s.lastShot.pocketed.some((e) => e.i < 18 && s.pieces[e.i].c === col)) pots++;
      }
    }
    games++;
    if (s.winner === 'H') hardWins++;
  }
  const potRate = pots / shots, winRate = hardWins / games, avg = totMs / n;
  console.log(`hard pot rate ${potRate.toFixed(3)}, hard beats medium ${hardWins}/${games}, avg ${avg.toFixed(1)} ms, max ${maxMs.toFixed(1)} ms`);
  assert.ok(potRate > 0.55, `pot rate ${potRate}`);
  assert.ok(winRate > 0.7, `win rate ${winRate}`);
  assert.ok(avg < 75, `avg decision ${avg} ms (desktop; phone budget 300 ms)`);
});

test('bot works from a view alone and on odd layouts', () => {
  const s = layout(fresh(), [[0, 0.5, 0.86], [9, 0.5, 0.14], [18, 0.02, 0.5]]);
  const v = game.view(s, 'A');
  const st = stateFromView(v);
  const r = chooseShot(st, 'A', 'easy', mulberry(2));
  assert.equal(game.validate(s, 'A', r.move), null);
});
