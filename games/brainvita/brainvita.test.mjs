import { test } from 'node:test';
import assert from 'node:assert/strict';
import game, { goalFor, startPool, ratingOf } from './index.js';
import { botMove, POLICY } from './bot.js';
import { SHAPES, BOARDS, startCells, legalJumps, applyJump, countMarbles } from './shapes.js';
import { beam, hint, finishHoles } from './solver.js';

const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const T = 1_000_000;
const make = (ids, options = {}, seed = 7) => game.setup({ players: ids, options, rng: seeded(seed), now: T });
const jumpOf = (shape, i) => ({ type: 'jump', from: shape.jumps[i].from, to: shape.jumps[i].to });
const movesOf = (board, hole) => POLICY.boards[board].line[hole].match(/../g).map((c) => jumpOf(SHAPES[board], parseInt(c, 36)));
const play = (state, id, moves, at = T + 1000) => moves.reduce((s, m, k) => {
  assert.equal(game.validate(s, id, m), null, `move ${k}`);
  return game.apply(s, id, m, { now: at + k, rng: Math.random });
}, state);

test('board shapes: hole counts, centre, jumps', () => {
  assert.deepEqual(BOARDS.map((b) => SHAPES[b].n), [33, 37, 15, 41]);
  assert.deepEqual(BOARDS.map((b) => SHAPES[b].jumps.length), [76, 92, 36, 100]);
  for (const b of BOARDS) {
    const s = SHAPES[b];
    assert.ok(s.centre >= 0);
    for (const p of s.syms) assert.equal(new Set(p).size, s.n);
  }
});

test('legality on every board: only a straight jump over a marble into a hole', () => {
  for (const board of BOARDS) {
    const shape = SHAPES[board];
    const s = make(['a'], { board });
    const legal = new Set(legalJumps(shape, s.boards.a.cells).map((j) => `${j.from}>${j.to}`));
    assert.ok(legal.size >= 1);
    for (let from = 0; from < shape.n; from++) {
      for (let to = 0; to < shape.n; to++) {
        const err = game.validate(s, 'a', { type: 'jump', from, to });
        assert.equal(err, legal.has(`${from}>${to}`) ? null : 'illegal-move');
      }
    }
    // Diagonal jumps exist on the triangle only (its one diagonal line direction).
    for (const j of shape.jumps) {
      const [r1, c1] = shape.holes[j.from];
      const [r2, c2] = shape.holes[j.to];
      if (board !== 'triangle') assert.ok(r1 === r2 || c1 === c2);
      else assert.ok(r1 === r2 || c1 === c2 || r2 - r1 === c2 - c1);
    }
    const j = legalJumps(shape, s.boards.a.cells)[0];
    const n = game.apply(s, 'a', { type: 'jump', from: j.from, to: j.to }, { now: T + 1 });
    assert.equal(countMarbles(n.boards.a.cells), shape.n - 2);
    assert.equal(n.boards.a.cells[j.over], '0');
    assert.equal(s.boards.a.history.length, 0, 'the old state is not changed');
  }
});

test('hostile moves are refused', () => {
  const s = make(['a', 'b']);
  for (const m of [null, 4, 'jump', [], {}, { type: 'jump' }, { type: 'jump', from: '4', to: 16 }, { type: 'fly', from: 1, to: 2 }]) {
    assert.equal(game.validate(s, 'a', m), 'bad-move');
  }
  assert.equal(game.validate(s, 'x', { type: 'done' }), 'not-in-game');
  assert.equal(game.validate(s, '__proto__', { type: 'done' }), 'not-in-game');
  assert.equal(game.validate(s, 'a', { type: 'undo' }), 'solo-only');
  assert.equal(game.validate(s, 'a', { type: 'restart' }), 'solo-only');
  assert.equal(game.apply(s, 'a', { type: 'jump', from: 0, to: 1 }, { now: T }), s);
});

test('options are clamped to known values', () => {
  const s = make(['a'], { board: 'moon', start: 'x', time: 999 });
  assert.deepEqual(s.opts, { board: 'english', start: 'centre', time: 5 });
  assert.equal(s.startHole, SHAPES.english.centre);
  assert.equal(s.endsAt, null, 'solo has no clock');
});

test('the recorded line of every start hole is legal and leaves what it says', () => {
  for (const board of BOARDS) {
    const shape = SHAPES[board];
    for (let h = 0; h < shape.n; h++) {
      let cells = startCells(shape, h);
      for (const m of movesOf(board, h)) {
        const j = legalJumps(shape, cells).find((x) => x.from === m.from && x.to === m.to);
        assert.ok(j, `${board} ${h}`);
        cells = applyJump(cells, j);
      }
      const { best, finish } = goalFor(board, h);
      assert.equal(countMarbles(cells), best, `${board} ${h}`);
      if (finish >= 0) assert.equal(cells[finish], '1');
    }
  }
});

test('best results: English 33 from the centre ends with one marble in the centre', () => {
  const shape = SHAPES.english;
  assert.deepEqual(goalFor('english', shape.centre), { best: 1, finish: shape.centre });
  assert.equal(startPool('english').length, 33);
  assert.equal(goalFor('french', SHAPES.french.centre).best, 2);
  assert.equal(finishHoles(SHAPES.french, startCells(SHAPES.french, SHAPES.french.centre)).length, 0, 'parity rules it out');
  assert.equal(goalFor('triangle', SHAPES.triangle.centre).best, 1);
  for (const b of BOARDS) assert.ok(startPool(b).length > 0);
});

test('the solver finds a one-marble solution for English 33 without the recorded line', () => {
  const shape = SHAPES.english;
  const t = Date.now();
  const r = beam(shape, startCells(shape, shape.centre), { target: shape.centre, width: 200, w: POLICY.w });
  assert.ok(r.solved);
  assert.equal(r.path.length, 31);
  assert.ok(Date.now() - t < 5000);
});

test('hint leads to the end from any point of a solvable game', () => {
  const shape = SHAPES.english;
  let cells = startCells(shape, shape.centre);
  while (legalJumps(shape, cells).length) {
    const h = hint(shape, cells, { target: shape.centre, w: POLICY.w });
    assert.ok(h.jump);
    cells = applyJump(cells, h.jump);
  }
  assert.equal(countMarbles(cells), 1);
  assert.equal(cells[shape.centre], '1');
});

test('solo: a perfect line ends the game as a win', () => {
  const s = play(make(['a']), 'a', movesOf('english', SHAPES.english.centre));
  assert.equal(s.over, true);
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: 31 } });
  const v = game.view(s, 'a');
  assert.equal(v.mine.rating, 'genius');
  assert.equal(v.reason, 'solved');
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, 'a', { type: 'undo' }), 'game-over');
});

function stuckSolo() {
  const shape = SHAPES.english;
  let s = make(['a']);
  const rng = seeded(3);
  while (legalJumps(shape, s.boards.a.cells).length) {
    const l = legalJumps(shape, s.boards.a.cells);
    const j = l[Math.floor(rng() * l.length)];
    s = game.apply(s, 'a', { type: 'jump', from: j.from, to: j.to }, { now: T + 5 });
  }
  return s;
}

test('solo: being stuck keeps the game open for undo, restart or finishing', () => {
  const s = stuckSolo();
  assert.equal(s.over, false);
  assert.equal(game.view(s, 'a').mine.stuck, true);
  assert.deepEqual(game.actors(s), ['a']);
  const u = game.apply(s, 'a', { type: 'undo' }, { now: T + 9 });
  assert.equal(countMarbles(u.boards.a.cells), countMarbles(s.boards.a.cells) + 1);
  assert.equal(game.view(u, 'a').mine.stuck, false);
  const r = game.apply(s, 'a', { type: 'restart' }, { now: T + 20 });
  assert.equal(r.boards.a.cells, startCells(SHAPES.english, SHAPES.english.centre));
  assert.equal(r.startedAt, T + 20);
  assert.equal(game.validate(r, 'a', { type: 'undo' }), 'nothing-to-undo');
  const d = game.apply(s, 'a', { type: 'done' }, { now: T + 30 });
  assert.equal(d.over, true);
  assert.equal(d.finishedAt, T + 30);
  assert.equal(game.result(d).winners.length, 0);
});

test('undo takes a whole game back exactly', () => {
  let s = stuckSolo();
  while (s.boards.a.history.length) s = game.apply(s, 'a', { type: 'undo' }, { now: T + 9 });
  assert.equal(s.boards.a.cells, startCells(SHAPES.english, SHAPES.english.centre));
});

test('rating ladder', () => {
  const at = (...on) => Array.from({ length: 33 }, (_, i) => (on.includes(i) ? '1' : '0')).join('');
  assert.equal(ratingOf(at(16), 16), 'genius');
  assert.equal(ratingOf(at(2), 16), 'brilliant');
  assert.equal(ratingOf(at(2), -1), 'genius');
  assert.deepEqual([2, 3, 4, 5, 6, 12].map((n) => ratingOf(at(...Array.from({ length: n }, (_, i) => i)), 16)),
    ['clever', 'sharp', 'steady', 'close', 'practise', 'practise']);
});

test('random start picks a solvable hole and is shared by everyone', () => {
  const seen = new Set();
  for (let k = 1; k < 40; k++) {
    for (const board of BOARDS) {
      const s = make(['a', 'b'], { board, start: 'random' }, k * 1000003);
      assert.ok(startPool(board).includes(s.startHole));
      assert.equal(s.boards.a.cells, s.boards.b.cells);
      if (board === 'english') seen.add(s.startHole);
    }
  }
  assert.ok(seen.size > 10);
});

test('race: fewest marbles wins, everyone moves at once', () => {
  const shape = SHAPES.english;
  let s = make(['a', 'b'], { time: 10 });
  assert.equal(s.endsAt, T + 600000);
  assert.deepEqual(game.actors(s), ['a', 'b']);
  assert.equal(game.deadline(s), s.endsAt);
  s = play(s, 'a', movesOf('english', shape.centre));
  assert.equal(s.over, false);
  assert.deepEqual(game.actors(s), ['b']);
  assert.equal(game.validate(s, 'a', { type: 'done' }), 'finished');
  s = game.apply(s, 'b', { type: 'done' }, { now: T + 2000 });
  assert.equal(s.over, true);
  assert.deepEqual(game.result(s), { winners: ['a'], draw: false, scores: { a: 31, b: 0 } });
});

test('race: equal marbles go to the faster finish, a dead heat is a draw', () => {
  const line = movesOf('english', SHAPES.english.centre);
  let s = make(['a', 'b']);
  s = play(s, 'b', line, T + 1000);
  s = play(s, 'a', line, T + 9000);
  assert.deepEqual(s.winners, ['b']);
  let d = make(['a', 'b']);
  d = game.onDeadline(d, { now: d.endsAt });
  assert.deepEqual(d.winners, ['a', 'b']);
  assert.equal(game.result(d).draw, true);
});

test('race: time out counts marbles; a stuck player beats an equal one still playing', () => {
  let s = make(['a', 'b', 'c']);
  assert.equal(game.onDeadline(s, { now: s.endsAt - 1 }), s);
  const [j] = legalJumps(SHAPES.english, s.boards.a.cells);
  const m = { type: 'jump', from: j.from, to: j.to };
  s = game.apply(s, 'a', m, { now: T + 10 });
  s = game.apply(s, 'b', m, { now: T + 10 });
  s = game.apply(s, 'b', { type: 'done' }, { now: T + 20 });
  s = game.onDeadline(s, { now: s.endsAt + 3 });
  assert.equal(s.over, true);
  assert.equal(s.reason, 'time');
  assert.deepEqual(s.winners, ['b']);
  assert.equal(game.deadline(s), null);
  // A move that arrives after time is not applied.
  const late = make(['a', 'b']);
  const x = game.apply(late, 'a', m, { now: late.endsAt + 1 });
  assert.equal(x.over, true);
  assert.equal(x.boards.a.history.length, 0);
});

test('view hides other boards', () => {
  let s = make(['a', 'b']);
  const [j] = legalJumps(SHAPES.english, s.boards.b.cells);
  s = game.apply(s, 'b', { type: 'jump', from: j.from, to: j.to }, { now: T + 10 });
  const v = game.view(s, 'a');
  assert.deepEqual(Object.keys(v.boards.b).sort(), ['done', 'doneAt', 'gone', 'left', 'moves']);
  assert.ok(!JSON.stringify(v).includes(s.boards.b.cells));
  assert.ok(!JSON.stringify(v).includes('history'));
  const spectator = game.view(s, null);
  assert.equal(spectator.mine, null);
  assert.ok(!/[01]{15}/.test(JSON.stringify(spectator)));
});

test('leaving: the race goes on with the rest, the last one left wins', () => {
  let s = make(['a', 'b', 'c', 'd']);
  s = game.removePlayer(s, 'a', { now: T + 5 });
  assert.equal(s.over, false);
  assert.deepEqual(game.actors(s), ['b', 'c', 'd']);
  assert.equal(game.validate(s, 'a', { type: 'done' }), 'not-in-game');
  s = game.removePlayer(s, 'b', { now: T + 6 });
  s = game.removePlayer(s, 'c', { now: T + 7 });
  assert.equal(s.over, true);
  assert.deepEqual(s.winners, ['d']);
  const solo = game.removePlayer(make(['a']), 'a', { now: T });
  assert.equal(solo.over, true);
  assert.deepEqual(solo.winners, []);
  // The player who left cannot win on marbles.
  let r = play(make(['a', 'b', 'c']), 'a', movesOf('english', SHAPES.english.centre));
  r = game.removePlayer(r, 'a', { now: T + 100 });
  r = game.onDeadline(r, { now: r.endsAt });
  assert.ok(!r.winners.includes('a'));
});

test('deterministic and plain JSON', () => {
  const run = () => {
    let s = make(['a', 'b'], { board: 'diamond', start: 'random' }, 11);
    const rng = seeded(5);
    for (let k = 0; k < 20 && !s.over; k++) {
      const id = game.actors(s)[k % game.actors(s).length];
      const { move } = botMove(game.view(s, id), id, 'easy', rng);
      s = game.apply(s, id, move, { now: T + k });
    }
    return s;
  };
  assert.deepEqual(run(), run());
  assert.deepEqual(JSON.parse(JSON.stringify(run())), run());
});

// One race: each bot moves after its own thinking time, as the engine runs them.
function race(levels, options, seed) {
  const rng = seeded(seed);
  const ids = levels.map((_, i) => `p${i}`);
  let s = make(ids, options, seed);
  const due = {};
  const ask = (id, now) => {
    const t = performance.now();
    const out = botMove(game.view(s, id), id, levels[ids.indexOf(id)], rng);
    slowest = Math.max(slowest, performance.now() - t);
    due[id] = { at: now + out.thinkMs, move: out.move };
  };
  ids.forEach((id) => ask(id, T));
  while (!s.over) {
    const live = game.actors(s);
    const id = live.reduce((a, b) => (due[a].at <= due[b].at ? a : b));
    const { at, move } = due[id];
    if (at >= s.endsAt) return game.onDeadline(s, { now: s.endsAt });
    assert.equal(game.validate(s, id, move), null);
    s = game.apply(s, id, move, { now: at });
    if (!s.over && !s.boards[id].done) ask(id, at);
  }
  return s;
}

let slowest = 0;

test('bots: legal on every board; hard beats easy and random; fast enough', () => {
  for (const [other, need] of [['easy', 0.97], ['medium', 0.9]]) {
    let wins = 0;
    for (let k = 1; k <= 100; k++) {
      const board = BOARDS[k % 4];
      const s = race(['hard', other], { board, start: k % 8 < 4 ? 'centre' : 'random', time: 5 }, k * 131);
      if (s.winners.length === 1 && s.winners[0] === 'p0') wins++;
    }
    assert.ok(wins / 100 >= need, `hard vs ${other}: ${wins}/100`);
  }
  assert.ok(slowest < 500, `slowest bot move ${slowest.toFixed(0)} ms`);
});
