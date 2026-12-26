// Run: node --test games/dots/dots.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import game from './index.js';
import { botMove, fromView, greedyLine, randomLine } from './bot.js';

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ctx = { rng: makeRng(1), now: 1000 };
const start = (players = ['a', 'b'], options = { size: 3 }) => game.setup({ players, options, rng: makeRng(1), now: 0 });
const mv = (o, r, c) => ({ o, r, c });
// Play a list of [player, o, r, c] moves.
function run(s, list) {
  for (const [p, o, r, c] of list) {
    const err = game.validate(s, p, mv(o, r, c));
    assert.equal(err, null, `${p} ${o}${r},${c}: ${err}`);
    s = game.apply(s, p, mv(o, r, c), ctx);
  }
  return s;
}

test('setup and options', () => {
  const s = start();
  assert.equal(s.size, 3);
  assert.equal(s.linesLeft, 24);
  assert.equal(s.turn, 'a');
  assert.equal(game.deadline(s), 30000);
  const d = game.setup({ players: ['a', 'b'], options: {}, now: 0 });
  assert.equal(d.size, 4);
  assert.equal(d.turnTime, 30);
  assert.throws(() => game.setup({ players: ['a', 'b'], options: { size: 7 } }));
  assert.throws(() => game.setup({ players: ['a', 'b'], options: { turnTime: 20 } }));
  assert.throws(() => game.setup({ players: ['a'] }));
  assert.throws(() => game.setup({ players: ['a', 'b', 'c', 'd', 'e'] }));
  assert.throws(() => game.setup({ players: ['a', 'a'] }));
  assert.deepEqual(game.actors(s), ['a']);
});

test('a box gives another turn; one line can close two boxes', () => {
  let s = start();
  // Box (0,0): h00, h10, v00, v01. Box (0,1): h01, h11, v01, v02.
  s = run(s, [['a', 'h', 0, 0], ['b', 'h', 1, 0], ['a', 'v', 0, 0]]);
  assert.equal(s.turn, 'b');
  s = run(s, [['b', 'h', 0, 1], ['a', 'h', 1, 1], ['b', 'v', 0, 2]]);
  assert.equal(s.turn, 'a');
  s = run(s, [['a', 'v', 0, 1]]); // closes (0,0) and (0,1)
  assert.equal(s.boxes[0], 'a');
  assert.equal(s.boxes[1], 'a');
  assert.equal(s.scores.a, 2);
  assert.equal(s.turn, 'a', 'extra turn');
  assert.deepEqual(s.lastBoxes, [{ r: 0, c: 0 }, { r: 0, c: 1 }]);
  const v = game.view(s, 'b');
  assert.deepEqual(v.lastMove, { o: 'v', r: 0, c: 1, by: 'a', auto: false });
  assert.equal(v.h[0], 'a');
  assert.equal(v.v[2], 'b');
  // Next line closes nothing: turn passes.
  s = run(s, [['a', 'h', 3, 2]]);
  assert.equal(s.turn, 'b');
  assert.deepEqual(s.lastBoxes, []);
});

function playOut(s, pick) {
  while (!s.over) {
    const id = s.turn;
    const m = pick(game.view(s, id), id);
    s = game.apply(s, id, m, ctx);
  }
  return s;
}
const firstOpen = (v) => {
  const n = v.size;
  const i = v.h.indexOf(null);
  if (i >= 0) return mv('h', Math.floor(i / n), i % n);
  const j = v.v.indexOf(null);
  return mv('v', Math.floor(j / (n + 1)), j % (n + 1));
};

test('game ends when every line is drawn; scores add up; result shape', () => {
  const s = playOut(start(), firstOpen);
  assert.equal(s.over, true);
  assert.equal(s.linesLeft, 0);
  assert.equal(s.scores.a + s.scores.b, 9);
  const r = game.result(s);
  assert.equal(r.draw, false);
  assert.equal(r.winners.length, 1);
  assert.ok(r.scores[r.winners[0]] >= 5);
  assert.equal(game.deadline(s), null);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, 'a', mv('h', 0, 0)), 'game-over');
  assert.equal(game.result(start()), null);
});

test('ties among leaders are a draw for all of them', () => {
  // Easy bots on 4x4 (16 boxes) end 8-8 often enough to see both outcomes.
  const rng = makeRng(3);
  let sawDraw = false, sawWin = false;
  for (let g = 0; g < 200 && !(sawDraw && sawWin); g++) {
    let s = game.setup({ players: ['a', 'b'], options: { size: 4 }, now: 0 });
    s = playOut(s, (v, id) => botMove(v, id, 'easy', rng).move);
    const r = game.result(s);
    const best = Math.max(...Object.values(r.scores));
    assert.deepEqual(r.winners, ['a', 'b'].filter((p) => r.scores[p] === best));
    assert.equal(r.draw, r.winners.length > 1);
    if (r.draw) sawDraw = true; else sawWin = true;
  }
  assert.ok(sawDraw && sawWin, 'saw both a draw (8-8) and a win');
});

test('3 and 4 players rotate in order and finish', () => {
  const rng = makeRng(4);
  for (const players of [['a', 'b', 'c'], ['a', 'b', 'c', 'd']]) {
    for (const size of [3, 4, 5, 6]) {
      let s = game.setup({ players, options: { size }, now: 0 });
      s = run(s, [['a', 'h', 0, 0], ['b', 'h', 0, 1], ['c', 'h', 0, 2]]);
      assert.equal(s.turn, players[3 % players.length]);
      s = playOut(s, (v, id) => botMove(v, id, ['easy', 'medium', 'hard'][players.indexOf(id) % 3], rng).move);
      const r = game.result(s);
      assert.equal(Object.values(r.scores).reduce((x, y) => x + y, 0), size * size);
      assert.ok(r.winners.length >= 1);
    }
  }
});

test('removePlayer: skipped in turn order, boxes stay; last one wins', () => {
  let s = start(['a', 'b', 'c']);
  s = run(s, [['a', 'h', 0, 0], ['b', 'h', 1, 0], ['c', 'v', 0, 0], ['a', 'v', 0, 1]]);
  assert.equal(s.scores.a, 1);
  assert.equal(s.turn, 'a');
  s = game.removePlayer(s, 'a', ctx);
  assert.equal(s.turn, 'b');
  assert.equal(s.scores.a, 1, 'boxes stay counted');
  assert.equal(s.boxes[0], 'a');
  assert.equal(game.validate(s, 'a', mv('h', 3, 0)), 'not-a-player');
  s = run(s, [['b', 'h', 3, 0]]);
  assert.equal(s.turn, 'c');
  s = run(s, [['c', 'h', 3, 1]]);
  assert.equal(s.turn, 'b', 'a is skipped');
  // Removing someone whose turn it is not keeps the turn.
  const t = game.removePlayer(s, 'c', ctx);
  assert.equal(t.over, true);
  assert.deepEqual(game.result(t).winners, ['b']);
  assert.equal(game.result(t).draw, false);
  // Unknown or repeated removal is a no-op.
  assert.equal(game.removePlayer(t, 'c', ctx), t);
  assert.equal(game.removePlayer(s, 'zz', ctx), s);
  // A leaver cannot win at the end: play out with b and c.
  let u = start(['a', 'b', 'c']);
  u = run(u, [['a', 'h', 0, 0], ['b', 'h', 1, 0], ['c', 'v', 0, 0], ['a', 'v', 0, 1]]);
  u = game.removePlayer(u, 'a', ctx);
  u = playOut(u, firstOpen);
  assert.ok(!game.result(u).winners.includes('a'));
});

test('timeouts draw a safe line for the player and keep the game going', () => {
  let s = start();
  const t0 = game.deadline(s);
  s = game.onDeadline(s, { rng: makeRng(9), now: t0 });
  assert.equal(s.linesLeft, 23);
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.lastMove.by, 'a');
  assert.equal(s.turn, 'b');
  assert.equal(game.deadline(s), t0 + 30000);
  // A full game of timeouts terminates.
  let n = 0;
  while (!s.over && n++ < 100) s = game.onDeadline(s, { rng: makeRng(n), now: game.deadline(s) });
  assert.equal(s.over, true);
  // Safe lines are preferred: with two sides on (0,0), the timeout avoids its two open sides.
  let x = start();
  x = run(x, [['a', 'h', 0, 0], ['b', 'v', 0, 0]]);
  for (let k = 0; k < 30; k++) {
    const y = game.onDeadline(x, { rng: makeRng(k), now: 0 });
    const { o, r, c } = y.lastMove;
    assert.ok(!(o === 'h' && r === 1 && c === 0) && !(o === 'v' && r === 0 && c === 1));
  }
});

test('hostile input is rejected', () => {
  const s = start();
  const bad = [null, undefined, 3, 'h00', [], ['h', 0, 0], { o: 'x', r: 0, c: 0 }, { o: 'h', r: '0', c: 0 },
    { o: 'h', r: 0.5, c: 0 }, { o: 'h', r: NaN, c: 0 }, { o: 'h', r: 0, c: Infinity }, { o: 'H', r: 0, c: 0 },
    { r: 0, c: 0 }, Object.create({ o: 'h', r: 0, c: 0 }), { o: ['h'], r: 0, c: 0 }];
  for (const m of bad) assert.equal(game.validate(s, 'a', m), 'bad-move', JSON.stringify(m));
  for (const m of [mv('h', 4, 0), mv('h', 0, 3), mv('v', 3, 0), mv('v', 0, 4), mv('h', -1, 0), mv('v', 0, -1)]) {
    assert.equal(game.validate(s, 'a', m), 'out-of-range', JSON.stringify(m));
  }
  assert.equal(game.validate(s, 'b', mv('h', 0, 0)), 'not-your-turn');
  assert.equal(game.validate(s, 'zz', mv('h', 0, 0)), 'not-a-player');
  assert.equal(game.validate(s, '__proto__', mv('h', 0, 0)), 'not-a-player');
  const t = run(s, [['a', 'h', 0, 0]]);
  assert.equal(game.validate(t, 'b', mv('h', 0, 0)), 'line-taken');
  assert.throws(() => game.apply(t, 'b', mv('h', 0, 0), ctx), /line-taken/);
  // Extra keys are ignored, not stored.
  const u = game.apply(s, 'a', { o: 'h', r: 0, c: 0, evil: 'x' }, ctx);
  assert.ok(!JSON.stringify(u).includes('evil'));
});

test('purity: no mutation and JSON round trip', () => {
  const s = start(['a', 'b', 'c'], { size: 4, turnTime: 15 });
  const snap = JSON.stringify(s);
  const t = game.apply(s, 'a', mv('v', 2, 4), ctx);
  game.onDeadline(s, { rng: makeRng(1), now: 5 });
  game.removePlayer(s, 'a', ctx);
  game.view(s, 'a');
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(t)), t);
  const v = game.view(t, null);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  v.h[0] = 'zz';
  assert.equal(t.h[0], null, 'view is a copy');
  // Determinism.
  const a1 = game.onDeadline(s, { rng: makeRng(5), now: 9 });
  const a2 = game.onDeadline(s, { rng: makeRng(5), now: 9 });
  assert.deepEqual(a1, a2);
});

// ---------- bot ----------
const agent = (kind) => (view, id, rng) => {
  if (kind === 'greedy' || kind === 'random') {
    const bd = fromView(view);
    const l = (kind === 'greedy' ? greedyLine : randomLine)(bd, rng);
    const m = bd.g.moves[l];
    return { o: m.o, r: m.r, c: m.c };
  }
  return botMove(view, id, kind, rng).move;
};
function winRate(a, b, games, size, seed) {
  const rng = makeRng(seed);
  let w = 0;
  for (let i = 0; i < games; i++) {
    const swap = i % 2 === 1;
    const ag = swap ? [b, a] : [a, b];
    let s = game.setup({ players: ['p0', 'p1'], options: { size }, now: 0 });
    while (!s.over) s = game.apply(s, s.turn, ag[+(s.turn === 'p1')](game.view(s, s.turn), s.turn, rng), ctx);
    const r = game.result(s);
    const me = swap ? 'p1' : 'p0';
    if (!r.draw && r.winners.includes(me)) w++;
  }
  return w / games;
}

test('bot moves are always legal, for every level and size', () => {
  const rng = makeRng(11);
  for (const d of ['easy', 'medium', 'hard']) for (const size of [3, 6]) {
    let s = game.setup({ players: ['x', 'y'], options: { size }, now: 0 });
    while (!s.over) {
      const { move, thinkMs } = botMove(game.view(s, s.turn), s.turn, d, rng);
      assert.equal(game.validate(s, s.turn, move), null);
      assert.ok(thinkMs >= 250 && thinkMs <= 1500);
      s = game.apply(s, s.turn, move, ctx);
    }
  }
  assert.equal(botMove(game.view(start(), 'b'), 'b', 'hard', rng).move, null, 'not its turn');
});

test('hard beats a greedy baseline on 4x4 more than 75% of the time', () => {
  const r = winRate(agent('hard'), agent('greedy'), 400, 4, 2024);
  console.log(`  hard vs greedy 4x4: ${(r * 100).toFixed(1)}%`);
  assert.ok(r > 0.75, `got ${r}`);
});

test('hard beats medium on 4x4', () => {
  const r = winRate(agent('hard'), agent('medium'), 300, 4, 31);
  console.log(`  hard vs medium 4x4: ${(r * 100).toFixed(1)}%`);
  assert.ok(r > 0.6, `got ${r}`);
});

test('medium beats random more than 80% of the time', () => {
  const r = winRate(agent('medium'), agent('random'), 300, 4, 77);
  console.log(`  medium vs random 4x4: ${(r * 100).toFixed(1)}%`);
  assert.ok(r > 0.8, `got ${r}`);
});

test('easy takes a free box about 60% of the time', () => {
  const rng = makeRng(5);
  let s = start();
  s = run(s, [['a', 'h', 0, 0], ['b', 'h', 1, 0], ['a', 'v', 0, 0]]); // b can close (0,0)
  let took = 0;
  for (let i = 0; i < 1000; i++) {
    const m = botMove(game.view(s, 'b'), 'b', 'easy', rng).move;
    if (m.o === 'v' && m.r === 0 && m.c === 1) took++;
  }
  assert.ok(took > 500 && took < 700, `took ${took}`);
});

test('hard keeps control with the double-cross (all but two)', () => {
  const rng = makeRng(3);
  // 4x4 with every horizontal line drawn: four chains of four boxes. a opens the top chain.
  let s = game.setup({ players: ['a', 'b'], options: { size: 4 }, now: 0 });
  const list = [];
  for (let r = 0; r <= 4; r++) for (let c = 0; c < 4; c++) list.push([list.length % 2 ? 'b' : 'a', 'h', r, c]);
  s = run(s, list);
  assert.equal(s.turn, 'a');
  s = run(s, [['a', 'v', 0, 0]]);
  const thinks = [];
  while (s.turn === 'b') {
    const { move, thinkMs } = botMove(game.view(s, 'b'), 'b', 'hard', rng);
    thinks.push(thinkMs);
    s = game.apply(s, 'b', move, ctx);
  }
  assert.equal(s.scores.b, 2, 'takes two, leaves two');
  assert.equal(s.turn, 'a');
  assert.ok(thinks[1] >= 250 && thinks[1] <= 500, 'quick second grab');
  // a takes the two handed-over boxes with one line and must then open another chain.
  s = run(s, [['a', 'v', 0, 3]]);
  assert.equal(s.scores.a, 2);
  assert.equal(s.turn, 'a');
  s = run(s, [['a', 'v', 1, 0]]);
  // b ends with the lion's share: plays it out.
  while (!s.over) s = game.apply(s, s.turn, botMove(game.view(s, s.turn), s.turn, 'hard', rng).move, ctx);
  assert.deepEqual(game.result(s).winners, ['b']);
});

test('hard opens a long chain at its end when no safe line is left', () => {
  // 3x3 with every horizontal line drawn: three chains of three.
  const rng = makeRng(4);
  let s = game.setup({ players: ['a', 'b'], options: { size: 3 }, now: 0 });
  const list = [];
  for (let r = 0; r <= 3; r++) for (let c = 0; c < 3; c++) list.push([list.length % 2 ? 'b' : 'a', 'h', r, c]);
  s = run(s, list);
  // 12 lines drawn: a to move, no safe line left; a opens one chain at an end.
  const { move } = botMove(game.view(s, s.turn), s.turn, 'hard', rng);
  assert.equal(move.o, 'v');
  assert.ok(move.c === 0 || move.c === 3, 'opens a chain at an end');
});

test('hard bot is fast on 6x6 (< 30 ms per move)', () => {
  const rng = makeRng(8);
  let worst = 0;
  // Two warm-up games first so the JIT is not measured.
  for (let g = 0; g < 12; g++) {
    let s = game.setup({ players: ['x', 'y'], options: { size: 6 }, now: 0 });
    while (!s.over) {
      const v = game.view(s, s.turn);
      const t = performance.now();
      const { move } = botMove(v, s.turn, 'hard', rng);
      if (g >= 2) worst = Math.max(worst, performance.now() - t);
      s = game.apply(s, s.turn, move, ctx);
    }
  }
  console.log(`  worst hard move on 6x6: ${worst.toFixed(1)} ms`);
  assert.ok(worst < 30, `worst ${worst}`);
});

test('policy.json is small and has learned weights', async () => {
  const fs = await import('node:fs');
  const raw = fs.readFileSync(new URL('./policy.json', import.meta.url), 'utf8');
  assert.ok(raw.length < 60000);
  const p = JSON.parse(raw);
  assert.ok(p.weights.some((w) => w !== 0));
});

test('three missed turns in a row take a player out; a real move resets the count', () => {
  let s = start(['a', 'b', 'c']);
  // a times out on each of its turns; b and c play real lines in between
  for (let k = 0; k < 3; k++) {
    s = game.onDeadline(s, { rng: makeRng(k), now: 1 });
    if (k < 2) {
      for (const id of ['b', 'c']) if (!s.over && s.turn === id) s = game.onDeadline({ ...s, timeouts: { ...s.timeouts, [id]: -5 } }, { rng: makeRng(k + 10), now: 1 });
    }
  }
  assert.ok(!s.active.includes('a'));
  assert.ok(!s.over);
  let r = start();
  r = game.onDeadline(r, { rng: makeRng(1), now: 1 });
  assert.equal(r.timeouts.a, 1);
  r = game.apply(r, 'b', game.view(r).h.indexOf(null) >= 0 ? firstOpenMove(r) : firstOpenMove(r), { now: 2 });
  if (r.turn === 'a') { r = game.apply(r, 'a', firstOpenMove(r), { now: 3 }); assert.equal(r.timeouts.a, 0); }
});

test('the streak lists every line and box of the current turn', () => {
  let s = start(['a', 'b']);
  s = run(s, [['a', 'h', 0, 0], ['b', 'v', 0, 0], ['a', 'h', 1, 0]]);
  // b closes box (0,0) with v(0,1) and goes again
  s = run(s, [['b', 'v', 0, 1]]);
  let v = game.view(s);
  assert.equal(v.streak.by, 'b'); assert.equal(v.streak.boxes.length, 1); assert.equal(v.streak.lines.length, 1);
  assert.equal(s.turn, 'b');
  s = game.apply(s, 'b', firstOpenMove(s), { now: 5 });
  v = game.view(s);
  if (s.turn !== 'b') { assert.equal(v.streak.lines.length, 2); assert.equal(v.streak.by, 'b'); }
});

function firstOpenMove(s) {
  const n = s.size;
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) if (s.h[r * n + c] === null) return { o: 'h', r, c };
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) if (s.v[r * (n + 1) + c] === null) return { o: 'v', r, c };
  return null;
}
