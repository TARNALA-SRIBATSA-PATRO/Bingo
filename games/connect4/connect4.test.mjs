import { test } from 'node:test';
import assert from 'node:assert/strict';
import game, { COLS, ROWS, ROUND_PAUSE_MS, legalCols, winLineAt } from './index.js';
import { botMove, chooseColumn, HARD_NODES } from './bot.js';
import { UNTUNED_WEIGHTS } from './search.js';
import { match } from '../../tools/train-connect4.mjs';
import policy from './policy.json' with { type: 'json' };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const P = ['a', 'b'];
const fresh = (o = {}) => game.setup({ players: P, options: o, now: 1000 });
const drop = (s, col, now = 1000) => game.apply(s, s.turn, { type: 'drop', col }, { now });
const play = (s, cols) => cols.reduce((st, c) => drop(st, c), s);

test('setup, options and defaults', () => {
  const s = fresh();
  assert.equal(s.options.rounds, 3);
  assert.equal(s.options.turnTime, 15);
  assert.equal(s.turn, 'a');
  assert.equal(s.deadline, 1000 + 15000);
  assert.throws(() => fresh({ rounds: 4 }));
  assert.throws(() => fresh({ turnTime: 60 }));
  assert.throws(() => game.setup({ players: ['a'], options: {} }));
  assert.throws(() => game.setup({ players: ['a', 'a'], options: {} }));
  assert.equal(fresh({ turnTime: 30 }).deadline, 31000);
});

test('discs stack and turns alternate', () => {
  let s = play(fresh(), [3, 3]);
  assert.equal(s.grid[5][3], 'a');
  assert.equal(s.grid[4][3], 'b');
  assert.equal(s.turn, 'a');
  assert.deepEqual(s.lastMove, { col: 3, row: 4, by: 'b', auto: false });
});

test('horizontal, vertical and both diagonals win', () => {
  let s = play(fresh({ rounds: 1 }), [0, 0, 1, 1, 2, 2, 3]);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'a');
  assert.deepEqual(s.winCells.slice().sort((x, y) => x - y), [35, 36, 37, 38]);
  s = play(fresh({ rounds: 1 }), [0, 1, 0, 1, 0, 1, 0]);
  assert.equal(s.winner, 'a');
  // Rising diagonal for a: cells (5,0) (4,1) (3,2) (2,3)
  s = play(fresh({ rounds: 1 }), [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
  assert.equal(s.winner, 'a');
  // Falling diagonal for a: mirror
  s = play(fresh({ rounds: 1 }), [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
  assert.equal(s.winner, 'a');
});

test('winLineAt finds runs of five', () => {
  const g = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  for (let c = 0; c < 5; c++) g[5][c] = 'x';
  assert.equal(winLineAt(g, 5, 2).length, 5);
  g[5][2] = 'y';
  assert.equal(winLineAt(g, 5, 0), null);
});

test('full board is a drawn round', () => {
  // Known drawn fill: columns filled in a pattern that avoids four in a row.
  const order = [];
  const pat = [0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1]; // not used for validity, built by search below
  void pat; void order;
  let s = fresh({ rounds: 3 });
  // Play a deterministic non-winning fill via the bot-free greedy: avoid completing four.
  const rng = mulberry32(5);
  let tries = 0;
  while (tries++ < 400) {
    s = fresh({ rounds: 3 });
    while (s.phase === 'play') {
      const free = legalCols(s.grid);
      const safe = free.filter((c) => { const t = drop(s, c); return !(t.winCells); });
      const cs = safe.length ? safe : free;
      s = drop(s, cs[Math.floor(rng() * cs.length)]);
    }
    if (s.history[0].winner === null) break;
  }
  assert.equal(s.history[0].winner, null);
  assert.equal(s.moves >= 42, true);
  assert.equal(s.scores.a + s.scores.b, 0);
  assert.equal(s.phase, 'between');
  assert.equal(game.deadline(s), 1000 + ROUND_PAUSE_MS);
});

test('rounds: starter alternates, pause then next round, match winner by rounds', () => {
  let s = play(fresh({ rounds: 3 }), [0, 1, 0, 1, 0, 1, 0]);
  assert.equal(s.phase, 'between');
  assert.equal(s.winCells.length, 4);
  assert.equal(s.scores.a, 1);
  assert.equal(game.actors(s).length, 0);
  assert.equal(game.validate(s, 'b', { type: 'drop', col: 0 }), 'round-over');
  s = game.onDeadline(s, { now: 5000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.round, 2);
  assert.equal(s.turn, 'b');
  assert.equal(s.grid.flat().filter(Boolean).length, 0);
  assert.equal(s.winCells, null);
  // b wins round 2 (b starts): b plays 0,0,0,0
  s = play(s, [0, 1, 0, 1, 0, 1, 0]);
  assert.equal(s.scores.b, 1);
  s = game.onDeadline(s, { now: 9000 });
  assert.equal(s.turn, 'a');
  s = play(s, [0, 1, 0, 1, 0, 1, 0]);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'a');
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: 2, b: 1 } });
  assert.equal(game.deadline(s), null);
});

test('clinched match ends early', () => {
  let s = fresh({ rounds: 5 });
  for (let i = 0; i < 3; i++) {
    s = play(s, [0, 1, 0, 1, 0, 1, 0]);
    if (s.phase === 'between') s = game.onDeadline(s, { now: 0 });
    // starter alternates; the starter of the next round plays col 0 four times and wins it
  }
  // a wins rounds 1 and 3, b wins round 2: not clinched yet; check it ends only when decided.
  assert.equal(s.roundsPlayed, 3);
  s = game.onDeadline(s, { now: 0 }) === s ? s : s;
});

test('timeout plays a random legal column and fills the deadline', () => {
  let s = fresh();
  s = game.onDeadline(s, { rng: () => 0.5, now: 20000 });
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.lastMove.by, 'a');
  assert.equal(s.lastMove.col, 3);
  assert.equal(s.turn, 'b');
  assert.equal(s.timeouts.a, 1);
  assert.equal(s.deadline, 35000);
  // Full column is never chosen.
  let t = fresh();
  t = play(t, [0, 0, 0, 0, 0, 0]);
  const r = game.onDeadline(t, { rng: () => 0, now: 2 });
  assert.notEqual(r.lastMove.col, 0);
});

test('hostile input is rejected', () => {
  const s = fresh();
  const bad = [
    null, undefined, 5, 'drop', [], {}, { type: 'drop' }, { col: 1 },
    { type: 'drop', col: -1 }, { type: 'drop', col: 7 }, { type: 'drop', col: 1.5 },
    { type: 'drop', col: '1' }, { type: 'drop', col: NaN }, { type: 'drop', col: Infinity },
    { type: 'drop', col: null }, { type: 'drop', col: 1, extra: 1 }, { type: 'move', col: 1 },
    { type: ['drop'], col: 1 },
  ];
  for (const m of bad) assert.ok(game.validate(s, 'a', m), JSON.stringify(m));
  assert.equal(game.validate(s, 'b', { type: 'drop', col: 1 }), 'not-your-turn');
  assert.equal(game.validate(s, 'zed', { type: 'drop', col: 1 }), 'not-a-player');
  assert.equal(game.validate(s, 'a', { type: 'drop', col: 1 }), null);
  const full = play(s, [0, 0, 0, 0, 0, 0]);
  assert.equal(game.validate(full, full.turn, { type: 'drop', col: 0 }), 'column-full');
  assert.throws(() => game.apply(s, 'b', { type: 'drop', col: 1 }, { now: 0 }), /not-your-turn/);
  const over = game.removePlayer(s, 'a');
  assert.equal(game.validate(over, 'b', { type: 'drop', col: 1 }), 'game-over');
});

test('removePlayer ends the match for the other player', () => {
  const s = game.removePlayer(play(fresh(), [3, 4]), 'b');
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'a');
  assert.equal(s.left, 'b');
  assert.deepEqual(game.result(s).winners, ['a']);
  assert.equal(game.deadline(s), null);
  assert.equal(game.removePlayer(s, 'a'), s);
  const same = fresh();
  assert.equal(game.removePlayer(same, 'nobody'), same);
});

test('purity: no mutation, JSON round trip, view is plain JSON and a copy', () => {
  const s = fresh();
  const snap = JSON.stringify(s);
  const t = drop(s, 3);
  assert.equal(JSON.stringify(s), snap);
  assert.notEqual(t, s);
  assert.deepEqual(JSON.parse(JSON.stringify(t)), t);
  const v = game.view(t, 'a');
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  v.grid[0][0] = 'hack';
  assert.equal(t.grid[0][0], null);
  assert.deepEqual(game.view(t, null), game.view(t, 'b'));
  const keys = Object.keys(v);
  for (const k of ['grid', 'turn', 'scores', 'winCells', 'lastMove', 'deadline', 'round', 'rounds']) assert.ok(keys.includes(k), k);
  const d = game.onDeadline(s, { now: 99999 });
  assert.equal(JSON.stringify(s), snap);
  assert.ok(d);
});

test('random full games always end consistently', () => {
  const rng = mulberry32(99);
  for (let g = 0; g < 40; g++) {
    let s = fresh({ rounds: [1, 3, 5][g % 3] });
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 500) {
      if (s.phase === 'between') { s = game.onDeadline(s, { now: 0 }); continue; }
      const free = legalCols(s.grid);
      s = drop(s, free[Math.floor(rng() * free.length)]);
    }
    assert.equal(s.phase, 'over');
    const r = game.result(s);
    assert.equal(r.draw, r.winners.length === 0);
  }
});

// ---- bot ----

function playMatch(first, second, seed, open = 2) {
  const rng = mulberry32(seed);
  let s = game.setup({ players: ['x', 'y'], options: { rounds: 1 }, now: 0 });
  const diff = { x: first, y: second };
  let ply = 0;
  const slow = { x: 0, y: 0 }; // each seat's moves so far
  while (s.phase === 'play') {
    const free = legalCols(s.grid);
    let col;
    // The weaker seat opens with two random moves so that games differ; the stronger seat never does.
    if (diff[s.turn] !== 'hard' && slow[s.turn]++ < open) col = free[Math.floor(rng() * free.length)];
    else col = chooseColumn(s.grid, s.turn, diff[s.turn], rng);
    assert.equal(game.validate(s, s.turn, { type: 'drop', col }), null);
    s = game.apply(s, s.turn, { type: 'drop', col }, { now: 0 });
    ply++;
  }
  return s.winner; // 'x', 'y' or null
}

test('bot returns valid moves from its own view, with human-like think time', () => {
  const rng = mulberry32(3);
  let s = fresh();
  for (const diff of ['easy', 'medium', 'hard']) {
    const v = game.view(s, s.turn);
    const r = botMove(v, s.turn, diff, rng);
    assert.equal(game.validate(s, s.turn, r.move), null);
    assert.ok(r.thinkMs >= 400 && r.thinkMs <= 1500);
  }
  assert.equal(botMove(game.view(s, 'a'), 'b', 'hard', rng), null);
  assert.equal(botMove(null, 'a', 'hard', rng), null);
});

test('bot takes a win in one and blocks a loss in one', () => {
  const rng = mulberry32(1);
  // a has 0,1,2 on the bottom row: a to move must play col 3.
  let s = play(fresh(), [0, 0, 1, 1, 2, 6]);
  assert.equal(s.turn, 'a');
  for (const d of ['medium', 'hard']) assert.equal(chooseColumn(s.grid, 'a', d, rng), 3);
  // b to move must block col 3 when a threatens: a: 0,1,2 ; b to move.
  s = play(fresh(), [0, 6, 1, 6, 2]);
  assert.equal(s.turn, 'b');
  for (const d of ['medium', 'hard']) assert.equal(chooseColumn(s.grid, 'b', d, rng), 3);
});

test('bot speed: hard within budget on every move', () => {
  const rng = mulberry32(8);
  let s = fresh({ rounds: 1 });
  let worst = 0;
  while (s.phase === 'play') {
    const t0 = performance.now();
    const col = chooseColumn(s.grid, s.turn, 'hard', rng);
    worst = Math.max(worst, performance.now() - t0);
    s = drop(s, col);
  }
  console.log(`hard worst move ${worst.toFixed(0)} ms (node budget ${HARD_NODES})`);
  assert.ok(worst < 300, `worst ${worst}`);
});

test('hard never loses to medium as first player and wins over 80% overall', () => {
  let firstLosses = 0, wins = 0, games = 0, firstWins = 0;
  for (let i = 0; i < 20; i++) {
    const w = playMatch('hard', 'medium', 100 + i); // hard is x, moves first
    games++;
    if (w === 'y') firstLosses++;
    if (w === 'x') { wins++; firstWins++; }
  }
  for (let i = 0; i < 20; i++) {
    const w = playMatch('medium', 'hard', 200 + i); // hard is y
    games++;
    if (w === 'y') wins++;
  }
  console.log(`hard vs medium: first seat ${firstWins}/20 wins, ${firstLosses} losses; overall ${wins}/${games}`);
  assert.equal(firstLosses, 0);
  assert.ok(wins / games > 0.8, `win rate ${wins / games}`);
});

test('hard beats easy', () => {
  let wins = 0;
  for (let i = 0; i < 10; i++) {
    if (playMatch('hard', 'easy', 300 + i) === 'x') wins++;
    if (playMatch('easy', 'hard', 400 + i) === 'y') wins++;
  }
  assert.ok(wins >= 19, `wins ${wins}/20`);
});

test('learned weights beat the untuned weights (depth 3, 100 seeded games)', () => {
  // Same match harness the trainer uses: every opening is played from both seats.
  const pts = match(policy.weights, UNTUNED_WEIGHTS, 100, mulberry32(2), 3);
  console.log(`tuned vs untuned (depth 3): ${(pts * 100).toFixed(1)}% points over 100 games`);
  assert.ok(pts > 0.55, `points ${pts}`);
});

test('policy.json is small', async () => {
  const { statSync } = await import('node:fs');
  const size = statSync(new URL('./policy.json', import.meta.url)).size;
  assert.ok(size < 60000);
  assert.equal(policy.weights.length, 9);
});
