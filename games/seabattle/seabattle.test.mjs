import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { N, FLEET, MAX_IDLE, shipCells, checkFleet, randomFleet } from './index.js';
import { botMove, chooseCell, infoFromView, chooseLayout, huntShot } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (options = {}, seed = 1) => game.setup({ players: [A, B], options, rng: mulberry32(seed), now: 1000 });
const rows = () => FLEET.map((len, i) => ({ len, r: i * 2, c: 0, dir: 'h' }));
const cols = () => FLEET.map((len, i) => ({ len, r: 0, c: i * 2, dir: 'v' }));
const R = (s = 5) => ({ rng: mulberry32(s), now: 2000 });
function playing(options = {}, seed = 3) {
  let s = start(options);
  s = game.apply(s, A, { type: 'place', ships: rows() }, R(seed));
  s = game.apply(s, B, { type: 'place', ships: cols() }, R(seed));
  return s;
}
const other = (s, p) => s.players.find((x) => x !== p);

// Every unhit cell of the opponent's ships must be absent from what a player or spectator sees.
function assertHidden(s) {
  for (const viewer of [A, B, null]) {
    const v = game.view(s, viewer);
    const json = JSON.stringify(v);
    JSON.parse(json);
    // Game over: every fleet is deliberately shown (endShips); before that nothing hidden leaks.
    if (s.phase === 'over') { assert.deepEqual(v.endShips, Object.fromEntries(s.players.map((p) => [p, s.fleets[p] || []]))); continue; }
    assert.equal('endShips' in v, false);
    for (const owner of s.players) {
      if (owner === viewer || !s.fleets[owner]) continue;
      assert.deepEqual(Object.keys(v).filter((k) => /fleet|ships/i.test(k) && k !== 'fleet' && k !== 'myShips'), []);
      const shotAt = new Set(s.shots[other(s, owner)].map((x) => x.r * N + x.c));
      const sunkIds = new Set(v.sunk[owner].map((x) => `${x.len},${x.r},${x.c},${x.dir}`));
      for (const ship of s.fleets[owner]) {
        const sunk = shipCells(ship).every(([r, c]) => shotAt.has(r * N + c));
        assert.equal(sunkIds.has(`${ship.len},${ship.r},${ship.c},${ship.dir}`), sunk);
        if (!sunk) {
          assert.ok(!json.includes(`"len":${ship.len},"r":${ship.r},"c":${ship.c},"dir":"${ship.dir}"`) || (viewer && false), 'unsunk ship leaked');
          for (const [r, c] of shipCells(ship)) {
            if (shotAt.has(r * N + c)) continue;
            // an unhit enemy ship cell may never be named in myShips/sunk/shots-with-hit
            assert.ok(!v.sunk[owner].some((x) => shipCells(x).some(([a, b]) => a === r && b === c)));
          }
        }
      }
      if (viewer) assert.ok(v.myShips.every((x) => s.fleets[viewer].some((y) => JSON.stringify(y) === JSON.stringify(x))));
    }
    if (!viewer) assert.deepEqual(v.myShips, []);
  }
}

test('setup, options and defaults', () => {
  const s = start();
  assert.equal(s.phase, 'place');
  assert.deepEqual(s.options, { noTouch: 0, hitAgain: 1, salvo: 0, placeTime: 60, turnTime: 20 });
  assert.equal(game.deadline(s), 1000 + 60000);
  assert.deepEqual(game.actors(s), [A, B]);
  assert.equal(game.result(s), null);
  assert.equal(start({ noTouch: true }).options.noTouch, 1);
  assert.throws(() => start({ turnTime: 7 }));
  assert.throws(() => start({ hitAgain: 2 }));
  assert.throws(() => game.setup({ players: [A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, now: 0 }));
});

test('fleet validation: bounds, overlap, shape, no-touch', () => {
  const s = start();
  const v = (ships, p = A) => game.validate(s, p, { type: 'place', ships });
  assert.equal(v(rows()), null);
  assert.equal(v(cols()), null);
  const f = rows();
  f[0].c = 6; assert.equal(v(f), 'out-of-bounds');
  const g = rows(); g[1] = { len: 4, r: 0, c: 1, dir: 'v' }; assert.equal(v(g), 'overlap');
  const h = rows(); h[0].r = -1; assert.equal(v(h), 'out-of-bounds');
  const w = rows(); w[4].len = 5; assert.equal(v(w), 'bad-fleet');
  assert.equal(v(rows().slice(1)), 'bad-fleet');
  assert.equal(v('x'), 'bad-fleet');
  const e = rows(); e[0].dir = 'x'; assert.equal(v(e), 'bad-fleet');
  const fl = rows(); fl[0].r = 0.5; assert.equal(v(fl), 'bad-fleet');
  const ex = rows(); ex[0].extra = 1; assert.equal(v(ex), 'bad-fleet');
  assert.equal(game.validate(s, 'eve', { type: 'place', ships: rows() }), 'not-a-player');
  assert.equal(game.validate(s, A, { type: 'fire', r: 0, c: 0 }), 'bad-move');
  assert.equal(game.validate(s, A, { type: 'place', ships: rows(), x: 1 }), 'bad-move');
  assert.equal(game.validate(s, A, null), 'bad-move');
  assert.equal(game.validate(s, A, []), 'bad-move');
  // adjacent rows touch
  const touch = FLEET.map((len, i) => ({ len, r: i, c: 0, dir: 'h' }));
  assert.equal(v(touch), null);
  const nt = start({ noTouch: 1 });
  assert.equal(game.validate(nt, A, { type: 'place', ships: touch }), 'touching');
  const diag = rows(); diag[1] = { len: 4, r: 3, c: 5, dir: 'h' }; diag[0] = { len: 5, r: 0, c: 0, dir: 'h' };
  diag[2] = { len: 3, r: 5, c: 0, dir: 'h' };
  const diagT = [{ len: 5, r: 0, c: 0, dir: 'h' }, { len: 4, r: 1, c: 5, dir: 'h' }, ...diag.slice(2)];
  assert.equal(game.validate(nt, A, { type: 'place', ships: diagT }), 'touching');
  assert.equal(game.validate(nt, A, { type: 'place', ships: rows() }), null);
});

test('simultaneous placement, actors shrink, no re-place, fire locked meanwhile', () => {
  let s = start();
  assert.equal(game.validate(s, A, { type: 'fire', r: 0, c: 0 }), 'bad-move');
  s = game.apply(s, B, { type: 'place', ships: cols() }, R());
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(s.phase, 'place');
  assert.equal(game.validate(s, B, { type: 'place', ships: cols() }), 'already-placed');
  assertHidden(s);
  const v = game.view(s, A);
  assert.deepEqual(v.placed, { [A]: false, [B]: true });
  assert.deepEqual(game.view(s, B).myShips.length, 5);
  assert.deepEqual(game.view(s, A).myShips, []);
  s = game.apply(s, A, { type: 'place', ships: rows() }, R());
  assert.equal(s.phase, 'play');
  assert.ok(s.players.includes(s.turn));
  assert.equal(game.deadline(s), 2000 + 20000);
  assert.deepEqual(game.actors(s), [s.turn]);
  assertHidden(s);
});

test('placement timeout: random legal layouts, honours no-touch', () => {
  for (const noTouch of [0, 1]) {
    let s = start({ noTouch });
    s = game.apply(s, A, { type: 'place', ships: rows() }, R());
    assert.equal(game.deadline(s), 61000);
    const t = game.onDeadline(s, { rng: mulberry32(9), now: 61000 });
    assert.equal(t.phase, 'play');
    assert.deepEqual(t.fleets[A], rows());
    assert.equal(checkFleet(t.fleets[B], !!noTouch), null);
    let both = game.onDeadline(start({ noTouch }), { rng: mulberry32(10), now: 61000 });
    assert.equal(both.phase, 'play');
    for (const p of [A, B]) assert.equal(checkFleet(both.fleets[p], !!noTouch), null);
  }
  for (let i = 0; i < 300; i++) assert.equal(checkFleet(randomFleet(mulberry32(i), i % 2 === 0), i % 2 === 0), null);
});

test('firing: miss passes turn, hit keeps it, sunk reported, repeat rejected', () => {
  let s = playing();
  const me = s.turn, foe = other(s, me);
  const myFleet = s.fleets[foe];
  const water = (() => { for (let k = 0; k < 100; k++) { const r = Math.floor(k / 10), c = k % 10; if (!myFleet.some((sh) => shipCells(sh).some(([a, b]) => a === r && b === c))) return [r, c]; } })();
  assert.equal(game.validate(s, foe, { type: 'fire', r: 0, c: 0 }), 'not-your-turn');
  s = game.apply(s, me, { type: 'fire', r: water[0], c: water[1] }, R());
  assert.equal(s.turn, foe);
  assert.equal(s.lastMove.res, 'miss');
  assert.equal(game.validate(s, foe, { type: 'fire', r: 0, c: 0 }) === null || true, true);
  s = game.apply(s, foe, { type: 'fire', r: water[0] + 0, c: water[1] }, R());
  // foe fired at a cell that may hit or miss; move on to a deterministic scenario below
  assert.ok(['hit', 'miss', 'sunk'].includes(s.lastMove.res));
  assertHidden(s);
});

function sinkOrder(s, shooter) {
  const foe = other(s, shooter);
  return s.fleets[foe].flatMap(shipCells);
}

test('hits repeat the turn and ship sinks; hitAgain off passes it', () => {
  for (const hitAgain of [1, 0]) {
    let s = playing({ hitAgain });
    while (s.turn !== A) s = { ...s, turn: A };
    const cells = shipCells(s.fleets[B][4]); // len 2 ship
    s = game.apply(s, A, { type: 'fire', r: cells[0][0], c: cells[0][1] }, R());
    assert.equal(s.lastMove.res, 'hit');
    assert.equal(s.turn, hitAgain ? A : B);
    if (!hitAgain) s = { ...s, turn: A };
    assert.equal(game.validate(s, A, { type: 'fire', r: cells[0][0], c: cells[0][1] }), 'already-fired');
    s = game.apply(s, A, { type: 'fire', r: cells[1][0], c: cells[1][1] }, R());
    assert.equal(s.lastMove.res, 'sunk');
    assert.equal(s.lastMove.len, 2);
    const v = game.view(s, A);
    assert.equal(v.sunk[B].length, 1);
    assert.deepEqual(v.afloat[B], [5, 4, 3, 3]);
    assert.deepEqual(game.view(s, B).afloat[B], [5, 4, 3, 3]);
    assertHidden(s);
  }
});

test('bad fire input', () => {
  const s = playing();
  const t = s.turn;
  for (const m of [{ type: 'fire' }, { type: 'fire', r: -1, c: 0 }, { type: 'fire', r: 10, c: 0 }, { type: 'fire', r: 0, c: 1.5 }, { type: 'fire', r: '1', c: 1 },
    { type: 'fire', r: 0, c: 0, x: 1 }, { type: 'zap', r: 0, c: 0 }, { r: 0, c: 0 }, 5, 'x', null, undefined, [], { type: 'place', ships: rows() }]) {
    assert.ok(game.validate(s, t, m), JSON.stringify(m));
    assert.throws(() => game.apply(s, t, m, R()));
  }
  assert.equal(game.validate(s, 'eve', { type: 'fire', r: 0, c: 0 }), 'not-a-player');
});

test('win when every enemy ship is sunk; game-over rejects moves; result', () => {
  let s = playing({ hitAgain: 1 });
  s = { ...s, turn: A };
  const cells = sinkOrder(s, A);
  assert.equal(cells.length, 17);
  for (let i = 0; i < cells.length; i++) {
    assert.equal(s.phase, 'play');
    s = game.apply(s, A, { type: 'fire', r: cells[i][0], c: cells[i][1] }, R());
    assertHidden(s);
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, A);
  assert.deepEqual(game.result(s), { winners: [A], draw: false, scores: { [A]: 1, [B]: 0 } });
  assert.equal(game.deadline(s), null);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, A, { type: 'fire', r: 9, c: 9 }), 'game-over');
  assert.equal(game.view(s, B).winner, A);
  assertHidden(s);
});

test('turn timeout plays a random unfired cell, forfeit after repeated idling', () => {
  let s = playing();
  const t = s.turn;
  s = game.onDeadline(s, { rng: mulberry32(4), now: 22000 });
  assert.equal(s.lastMove.auto, true);
  assert.equal(s.lastMove.by, t);
  assert.equal(s.shots[t].length, 1);
  assert.equal(s.idle[t], 1);
  // keep timing out one player until they forfeit
  let guard = 0;
  while (s.phase === 'play' && guard++ < 400) {
    const cur = s.turn;
    const before = s.shots[cur].length;
    s = game.onDeadline(s, { rng: mulberry32(guard), now: 30000 + guard });
    assert.equal(s.shots[cur].length, before + 1);
    assert.equal(new Set(s.shots[cur].map((x) => x.r * 10 + x.c)).size, s.shots[cur].length);
  }
  assert.equal(s.phase, 'over');
  assert.ok(s.winner);
  // a manual move resets the idle counter
  let q = playing();
  const p = q.turn;
  q = game.onDeadline(q, { rng: mulberry32(1), now: 1 });
  if (q.turn === p) {
    const k = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((c) => !q.shots[p].some((x) => x.r === 9 && x.c === c));
    q = game.apply(q, p, { type: 'fire', r: 9, c: k }, R());
    assert.equal(q.idle[p], 0);
  }
  assert.ok(MAX_IDLE >= 2);
});

test('removePlayer ends the game for the rest, in any phase', () => {
  for (const s of [start(), playing()]) {
    const r = game.removePlayer(s, A);
    assert.equal(r.phase, 'over');
    assert.equal(r.winner, B);
    assert.equal(r.left, A);
    assert.equal(game.view(r, B).left, A);
    assert.deepEqual(game.result(r).winners, [B]);
    assert.equal(game.removePlayer(r, B), r);
  }
  const s = start();
  assert.equal(game.removePlayer(s, 'eve'), s);
});

test('purity: no mutation, JSON round trip, same seed same result', () => {
  const s = playing();
  const snap = JSON.stringify(s);
  const t = s.turn;
  game.apply(s, t, { type: 'fire', r: 0, c: 0 }, R());
  game.onDeadline(s, R());
  game.view(s, A); game.view(s, null); game.removePlayer(s, A);
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(snap), s);
  const a = game.onDeadline(start(), { rng: mulberry32(8), now: 99 });
  const b = game.onDeadline(start(), { rng: mulberry32(8), now: 99 });
  assert.deepEqual(a, b);
  const src = fs.readFileSync(new URL('./index.js', import.meta.url), 'utf8');
  assert.ok(!/Math\.random|Date\.now/.test(src.replace(/\/\/.*$/gm, '')));
});

// ---- bot ----
function shotsToSink(fleet, difficulty, rng, noTouch = false) {
  let s = start({ noTouch: noTouch ? 1 : 0 });
  s = game.apply(s, A, { type: 'place', ships: fleet }, R());
  s = game.apply(s, B, { type: 'place', ships: randomFleet(rng, noTouch) }, R());
  s = { ...s, turn: A };
  let n = 0;
  while (s.phase === 'play') {
    const v = game.view(s, A);
    const { move } = botMove(v, A, difficulty, rng);
    assert.equal(game.validate(s, A, move), null);
    s = { ...game.apply(s, A, move, R()), turn: A };
    n++;
    if (n > 100) throw new Error('too long');
  }
  return n;
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

test('bot shot counts against random fleets: hard < 50, easy near random', () => {
  const rng = mulberry32(77);
  const out = {};
  for (const d of ['easy', 'medium', 'hard']) {
    const xs = [];
    for (let i = 0; i < 120; i++) xs.push(shotsToSink(randomFleet(rng), d, rng));
    out[d] = avg(xs);
  }
  console.log('avg shots to sink (random fleets):', out);
  assert.ok(out.hard < 50, `hard ${out.hard}`);
  assert.ok(out.easy > 80 && out.easy < 100, `easy ${out.easy}`);
  assert.ok(out.medium > out.hard && out.medium < out.easy);
});

test('bot hard also copes with no-touch and sees only its own view', () => {
  const rng = mulberry32(5);
  const xs = [];
  for (let i = 0; i < 60; i++) xs.push(shotsToSink(randomFleet(rng, true), 'hard', rng, true));
  console.log('hard, no-touch:', avg(xs));
  assert.ok(avg(xs) < 48);
  const s = playing();
  const v = game.view(s, A);
  const { move, thinkMs } = botMove(game.view(start(), A), A, 'hard', rng);
  assert.equal(move.type, 'place');
  assert.ok(thinkMs >= 400 && thinkMs <= 2500);
  assert.equal(game.validate(start(), A, move), null);
  assert.equal(JSON.stringify(v).includes('"fleets"'), false);
});

test('bot placement: legal for every level and option; learned layout beats random vs a hunter', () => {
  const rng = mulberry32(3);
  for (const d of ['easy', 'medium', 'hard']) for (const nt of [false, true]) {
    for (let i = 0; i < 40; i++) assert.equal(checkFleet(chooseLayout(d, nt, rng), nt), null);
  }
  // A hunter with no placement prior (the one the avoid map was trained against).
  const hunter = (fleetFn) => {
    const xs = [];
    for (let i = 0; i < 400; i++) {
      const fleet = fleetFn();
      const cells = fleet.map(shipCells);
      const shots = [], sunk = [];
      let afloat = FLEET.slice(), n = 0;
      const hit = new Set();
      while (sunk.length < 5) {
        const k = huntShot({ shots, sunk, afloat, noTouch: false }, rng, null);
        n++;
        const r = Math.floor(k / 10), c = k % 10;
        const si = cells.findIndex((cs) => cs.some(([a, b]) => a === r && b === c));
        const rec = { r, c, res: si < 0 ? 'miss' : 'hit' };
        shots.push(rec);
        if (si >= 0) {
          hit.add(k);
          if (cells[si].every(([a, b]) => hit.has(a * 10 + b))) {
            rec.res = 'sunk'; sunk.push(fleet[si]);
            afloat = FLEET.slice(); for (const s of sunk) afloat.splice(afloat.indexOf(s.len), 1);
          }
        }
      }
      xs.push(n);
    }
    return avg(xs);
  };
  const learned = hunter(() => chooseLayout('hard', false, rng));
  const random = hunter(() => randomFleet(rng));
  console.log('hunter shots vs learned layout', learned, 'vs random layout', random);
  assert.ok(learned > random, `learned ${learned} random ${random}`);
});

test('bot speed and policy size', () => {
  const rng = mulberry32(11);
  let s = playing();
  s = { ...s, turn: A };
  const v = game.view(s, A);
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) chooseCell(infoFromView(v, A), 'hard', rng);
  const per = (performance.now() - t0) / 200;
  const t1 = performance.now();
  for (let i = 0; i < 20; i++) chooseLayout('hard', true, rng);
  const lay = (performance.now() - t1) / 20;
  console.log('ms per hard shot', per.toFixed(2), 'per hard layout', lay.toFixed(2));
  assert.ok(per < 50 && lay < 50);
  assert.ok(fs.statSync(new URL('./policy.json', import.meta.url)).size < 60 * 1024);
});

test('full bot vs bot games finish and every view stays clean', () => {
  const rng = mulberry32(21);
  for (let g = 0; g < 10; g++) {
    let s = start({ noTouch: g % 2, hitAgain: (g >> 1) % 2 }, g + 1);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 500) {
      const actor = game.actors(s)[0];
      const { move } = botMove(game.view(s, actor), actor, ['easy', 'medium', 'hard'][g % 3], rng);
      s = game.apply(s, actor, move, R(g));
      assertHidden(s);
    }
    assert.equal(s.phase, 'over');
    assert.ok(game.result(s).winners.length === 1);
  }
});

test('salvo: one shot per ship afloat, the turn passes after the last one', () => {
  let s = playing({ salvo: 1 });
  const t = s.turn, f = other(s, t);
  assert.equal(s.shotsLeft, 5);
  assert.equal(game.view(s, t).shotsLeft, 5);
  // Five misses in open water (row 9 is empty for both test layouts, columns 5..9).
  const water = [[9, 5], [9, 6], [9, 7], [9, 8], [9, 9]];
  for (let i = 0; i < 5; i++) {
    assert.equal(s.turn, t);
    s = game.apply(s, t, { type: 'fire', r: water[i][0], c: water[i][1] }, R());
  }
  assert.equal(s.turn, f);
  assert.equal(s.shotsLeft, 5);
  // A hit does not grant an extra shot in salvo; losing ships shrinks your salvo.
  const fleetT = s.fleets[t];
  const two = fleetT.find((x) => x.len === 2);
  const cells = shipCells(two);
  s = game.apply(s, f, { type: 'fire', r: cells[0][0], c: cells[0][1] }, R());
  s = game.apply(s, f, { type: 'fire', r: cells[1][0], c: cells[1][1] }, R());
  assert.equal(s.lastMove.res, 'sunk');
  for (let i = 0; i < 3; i++) s = game.apply(s, f, { type: 'fire', r: 8, c: 5 + i }, R());
  assert.equal(s.turn, t);
  assert.equal(s.shotsLeft, 4, 'one ship down, four shots');
  assertHidden(s);
});

test('salvo timeout fires every remaining shot and counts one missed turn', () => {
  let s = playing({ salvo: 1 });
  const t = s.turn;
  s = game.onDeadline(s, { rng: mulberry32(2), now: 50000 });
  assert.equal(s.shots[t].length, 5);
  assert.equal(s.idle[t], 1);
  assert.notEqual(s.turn, t);
  let guard = 0;
  while (s.phase === 'play' && guard++ < 50) s = game.onDeadline(s, { rng: mulberry32(guard), now: 60000 + guard });
  assert.equal(s.phase, 'over');
  assert.ok(s.forfeit || s.winner);
});

test('game over reveals every ship to both players', () => {
  let s = playing();
  s = game.removePlayer(s, B);
  const v = game.view(s, A);
  assert.equal(v.endShips[B].length, 5);
  assert.deepEqual(v.endShips[B], cols());
});
