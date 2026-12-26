import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { ARMY, RANKS, LAKES, battle, homeSquares, randomLayout, validLayout, QUIET_LIMIT } from './index.js';
import { botMove, belief, chooseLayout } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// front row then back row, from each player's own left
const LAYOUT = ['N', 'N', 'A', 'D', 'S', 'G', 'N', 'N', 'K', 'J', 'R', 'J', 'D', 'C', 'A', 'K'];
const start = (o = {}) => game.setup({ players: [A, B], options: o, now: 1000 });
const ready = (la = LAYOUT, lb = LAYOUT) => {
  let s = start();
  s = game.apply(s, A, { type: 'setup', layout: la }, { now: 2000 });
  s = game.apply(s, B, { type: 'setup', layout: lb }, { now: 3000 });
  return s;
};
const mv = (from, to) => ({ type: 'move', from, to });
const play = (s, id, m) => {
  const e = game.validate(s, id, m);
  assert.equal(e, null, `${JSON.stringify(m)}: ${e}`);
  return game.apply(s, id, m, { now: 5000 });
};
// A custom field: list of [sq, seat, rank]; A to move.
const field = (list, turn = A) => {
  const s = ready();
  s.pieces = list.map(([sq, seat, rank]) => ({ id: sq, seat, rank, sq, alive: true, moved: false, revealed: false }));
  s.turn = turn;
  s.history = {};
  return s;
};
const rankAt = (s, sq) => s.pieces.find((p) => p.alive && p.sq === sq)?.rank;

test('army and battle table', () => {
  assert.equal(Object.values(ARMY).reduce((a, b) => a + b, 0), 16);
  assert.ok(validLayout(LAYOUT));
  assert.equal(battle('S', 'G'), 'att');
  assert.equal(battle('N', 'S'), 'def');
  assert.equal(battle('D', 'D'), 'both');
  assert.equal(battle('C', 'S'), 'att', 'Gupthchar attacking the Senapati wins');
  assert.equal(battle('S', 'C'), 'att', 'but loses when attacked');
  assert.equal(battle('C', 'N'), 'def');
  assert.equal(battle('K', 'J'), 'defuse');
  assert.equal(battle('S', 'J'), 'both', 'a trap springs once and takes the attacker with it');
  assert.equal(battle('C', 'R'), 'flag');
  for (let k = 0; k < 20; k++) assert.ok(validLayout(randomLayout(mulberry32(k))));
  for (let k = 0; k < 20; k++) for (const d of ['easy', 'medium', 'hard']) assert.ok(validLayout(chooseLayout(d, mulberry32(k))));
});

test('setup phase: both arrange at once, hidden from each other', () => {
  let s = start();
  assert.equal(s.phase, 'setup');
  assert.deepEqual(game.actors(s), [A, B]);
  assert.equal(game.deadline(s), 121000);
  assert.equal(game.validate(s, A, mv(48, 40)), 'must-set-up');
  for (const bad of [null, { type: 'setup' }, { type: 'setup', layout: LAYOUT.slice(1) }, { type: 'setup', layout: [...LAYOUT.slice(1), 'S'] }, { type: 'setup', layout: [...LAYOUT.slice(1), 'X'] }, { type: 'setup', layout: LAYOUT, x: 1 }]) {
    assert.notEqual(game.validate(s, A, bad), null, JSON.stringify(bad));
  }
  s = game.apply(s, A, { type: 'setup', layout: LAYOUT }, { now: 2000 });
  assert.deepEqual(game.actors(s), [B]);
  assert.equal(game.validate(s, A, { type: 'setup', layout: LAYOUT }), 'already-set');
  const vb = game.view(s, B);
  assert.equal(vb.pieces.length, 0, 'B sees nothing of A during setup');
  assert.deepEqual(vb.ready, [true, false]);
  const va = game.view(s, A);
  assert.equal(va.pieces.length, 16);
  assert.equal(va.pieces.find((p) => p.sq === 60).rank, 'S'.replace('S', LAYOUT[12]));
  s = game.apply(s, B, { type: 'setup', layout: LAYOUT }, { now: 3000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, A);
  // north's layout is mirrored: its front-left is square 15
  assert.deepEqual(homeSquares(1).slice(0, 2), [15, 14]);
  assert.equal(rankAt(s, 15), 'N');
  assert.equal(rankAt(s, 1), 'R'.replace('R', LAYOUT[14]));
  assert.equal(rankAt(s, 5), 'R');
});

test('hidden ranks never leak in a view', () => {
  let s = ready();
  const rng = mulberry32(4);
  for (let i = 0; i < 400 && s.phase === 'play'; i++) {
    for (const [id, seat] of [[A, 0], [B, 1], [null, -1]]) {
      const v = game.view(s, id);
      for (const p of v.pieces) {
        const real = s.pieces.find((q) => q.id === p.id);
        if (p.seat === seat) assert.equal(p.rank, real.rank);
        else if (!real.revealed) assert.equal(p.rank, null, `piece ${p.id} leaks to ${id}`);
        assert.deepEqual(Object.keys(p).sort(), ['id', 'moved', 'rank', 'revealed', 'seat', 'sq']);
      }
      // nothing else in the view names a hidden rank: the only ranks are on own/revealed pieces,
      // the fallen lists and the last battle
      const clean = JSON.parse(JSON.stringify(v));
      delete clean.pieces; delete clean.lost; if (clean.lastMove) delete clean.lastMove.battle;
      assert.ok(!/"[SGADNKCJR]"/.test(JSON.stringify(clean)), JSON.stringify(clean));
      if (id) assert.ok(v.legal.every((m) => Object.keys(m).join() === 'type,from,to'));
    }
    const v = game.view(s, s.turn);
    s = game.apply(s, s.turn, v.legal[Math.floor(rng() * v.legal.length)], { now: i });
  }
  // the opponent's legal moves are never shown
  const t = ready();
  assert.equal(game.view(t, B).legal.length, 0);
  assert.ok(game.view(t, A).legal.length > 0);
});

test('moves: one step, gallop, lakes, fixed pieces', () => {
  const s = ready();
  assert.equal(game.validate(s, B, mv(15, 23)), 'not-your-turn');
  assert.equal(game.validate(s, A, mv(15, 23)), 'not-your-piece');
  assert.equal(game.validate(s, A, mv(48, 32)), 'not-a-step');
  assert.equal(game.validate(s, A, mv(48, 49)), 'square-taken');
  assert.equal(game.validate(s, A, mv(48, 41)), 'not-a-step');
  assert.equal(game.validate(s, A, mv(48, 40)), null);
  assert.equal(game.validate(s, A, mv(58, 50)), 'cannot-move', 'a Jaal never moves');
  for (const bad of [mv(-1, 0), mv(48, 64), mv(1.5, 2), { type: 'move', from: '48', to: 40 }, { type: 'move', from: 48 }]) assert.notEqual(game.validate(s, A, bad), null);
  // Ashwarohi at 50 gallops two squares
  assert.equal(game.validate(s, A, mv(50, 34)), 'lake');
  const f = field([[41, 0, 'A'], [63, 0, 'R'], [0, 1, 'R'], [9, 1, 'N']]);
  let t = play(f, A, mv(41, 25));
  assert.equal(t.lastMove.gallop, true);
  assert.equal(game.view(t, B).pieces.find((p) => p.id === 41).rank, 'A', 'a gallop reveals the Ashwarohi');
  assert.equal(game.validate(field([[41, 0, 'N'], [63, 0, 'R'], [0, 1, 'R']]), A, mv(41, 25)), 'not-a-step');
  // no gallop over a piece
  assert.equal(game.validate(field([[41, 0, 'A'], [33, 1, 'N'], [63, 0, 'R'], [0, 1, 'R']]), A, mv(41, 25)), 'not-a-step');
});

test('battles reveal both ranks and resolve', () => {
  // stronger attacker wins and is revealed
  let s = field([[40, 0, 'S'], [32, 1, 'G'], [63, 0, 'R'], [0, 1, 'R'], [7, 1, 'N']]);
  s = play(s, A, mv(40, 32));
  assert.deepEqual(s.lastMove.battle, { att: 'S', def: 'G', result: 'att', attId: 40, defId: 32 });
  assert.equal(rankAt(s, 32), 'S');
  assert.deepEqual(s.lost[1], ['G']);
  assert.equal(game.view(s, B).pieces.find((p) => p.sq === 32).rank, 'S');
  // defender wins
  let d = field([[40, 0, 'N'], [32, 1, 'D'], [63, 0, 'R'], [62, 0, 'N'], [0, 1, 'R']]);
  d = play(d, A, mv(40, 32));
  assert.equal(rankAt(d, 32), 'D');
  assert.equal(game.view(d, A).pieces.find((p) => p.sq === 32).rank, 'D', 'the winning defender is revealed');
  // trap springs: both fall; Khanak clears it
  let j = field([[40, 0, 'G'], [32, 1, 'J'], [63, 0, 'R'], [62, 0, 'N'], [0, 1, 'R'], [7, 1, 'N']]);
  j = play(j, A, mv(40, 32));
  assert.equal(rankAt(j, 32), undefined);
  assert.deepEqual(j.lost, [['G'], ['J']]);
  let k = field([[40, 0, 'K'], [32, 1, 'J'], [63, 0, 'R'], [0, 1, 'R'], [7, 1, 'N']]);
  k = play(k, A, mv(40, 32));
  assert.equal(rankAt(k, 32), 'K');
  // spy takes the Senapati only when attacking
  let c = field([[40, 0, 'C'], [32, 1, 'S'], [63, 0, 'R'], [0, 1, 'R'], [7, 1, 'N']]);
  c = play(c, A, mv(40, 32));
  assert.equal(rankAt(c, 32), 'C');
  let c2 = field([[40, 0, 'C'], [32, 1, 'S'], [63, 0, 'R'], [62, 0, 'N'], [0, 1, 'R']], B);
  c2 = play(c2, B, mv(32, 40));
  assert.equal(rankAt(c2, 40), 'S');
  // equal ranks both fall
  let e = field([[40, 0, 'N'], [32, 1, 'N'], [63, 0, 'R'], [62, 0, 'N'], [0, 1, 'R'], [7, 1, 'N']]);
  e = play(e, A, mv(40, 32));
  assert.equal(rankAt(e, 32), undefined); assert.equal(rankAt(e, 40), undefined);
});

test('win: take the banner, or the opponent cannot move; the field is shown at the end', () => {
  let s = field([[8, 0, 'C'], [0, 1, 'R'], [63, 0, 'R'], [7, 1, 'N']]);
  s = play(s, A, mv(8, 0));
  assert.equal(s.phase, 'over'); assert.equal(s.winner, A); assert.equal(s.reason, 'banner');
  assert.deepEqual(game.result(s).winners, [A]);
  assert.ok(game.view(s, B).pieces.every((p) => p.rank), 'all ranks shown after the game');
  // B is left with only fixed pieces after A takes its last mover
  let t = field([[40, 0, 'S'], [32, 1, 'N'], [63, 0, 'R'], [0, 1, 'R'], [1, 1, 'J']]);
  t = play(t, A, mv(40, 32));
  assert.equal(t.phase, 'over'); assert.equal(t.winner, A); assert.equal(t.reason, 'stuck');
});

test('draws: quiet limit and repetition', () => {
  let s = field([[40, 0, 'N'], [63, 0, 'R'], [16, 1, 'N'], [0, 1, 'R']]);
  s.quiet = QUIET_LIMIT - 1;
  s = play(s, A, mv(40, 41));
  assert.equal(s.reason, 'quiet'); assert.equal(s.draw, true);
  let r = field([[40, 0, 'N'], [63, 0, 'R'], [16, 1, 'N'], [0, 1, 'R']]);
  const seq = [[A, mv(40, 41)], [B, mv(16, 17)], [A, mv(41, 40)], [B, mv(17, 16)]];
  for (let k = 0; k < 3 && r.phase === 'play'; k++) for (const [id, m] of seq) if (r.phase === 'play') r = play(r, id, m);
  assert.equal(r.reason, 'repetition');
});

test('timeouts: random layout in setup, random move in play, forfeit after three', () => {
  let s = start();
  s = game.apply(s, A, { type: 'setup', layout: LAYOUT }, { now: 2000 });
  s = game.onDeadline(s, { rng: mulberry32(3), now: 200000 });
  assert.equal(s.phase, 'play');
  assert.equal(s.pieces.filter((p) => p.seat === 1).length, 16);
  assert.equal(s.timeouts[B], 1);
  assert.equal(s.deadline, 230000);
  s = game.onDeadline(s, { rng: () => 0.3, now: 240000 });
  assert.equal(s.turn, B); assert.equal(s.lastMove.auto, true);
  s = game.onDeadline(s, { rng: () => 0.3 });
  assert.equal(s.timeouts[B], 2);
  s = game.onDeadline(s, { rng: () => 0.3 });
  s = game.onDeadline(s, { rng: () => 0.3 });
  assert.equal(s.phase, 'over'); assert.equal(s.winner, A); assert.equal(s.reason, 'timeout');
});

test('leaving: in setup or play, the other player wins', () => {
  const s = game.removePlayer(start(), A);
  assert.equal(s.winner, B); assert.equal(s.reason, 'left');
  const t = game.removePlayer(ready(), B);
  assert.equal(t.winner, A);
  assert.equal(game.removePlayer(t, A), t);
  assert.equal(game.validate(t, A, mv(48, 40)), 'game-over');
});

test('random games end and are deterministic', () => {
  const run = (seed) => {
    const rng = mulberry32(seed);
    let s = ready(randomLayout(rng), randomLayout(rng));
    for (let i = 0; i < 3000 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      s = game.apply(s, s.turn, v.legal[Math.floor(rng() * v.legal.length)], { now: i });
    }
    return s;
  };
  for (let seed = 1; seed <= 20; seed++) assert.equal(run(seed).phase, 'over');
  assert.deepEqual(run(9), run(9));
});

test('belief: consistent with what is public, never with what is hidden', () => {
  const s = ready();
  const v = game.view(s, B);
  const bel = belief(v);
  assert.equal(bel.size, 16);
  let flagMass = 0, sum = 0;
  for (const d of bel.values()) { flagMass += d.R || 0; for (const x of Object.values(d)) sum += x; }
  assert.ok(Math.abs(flagMass - 1) < 0.01);
  assert.ok(Math.abs(sum - 16) < 0.01);
  // a piece that moved is not a trap or banner
  const t = play(s, A, mv(48, 40));
  const d = belief(game.view(t, B)).get(48);
  assert.ok(!d.J && !d.R);
  // the belief depends only on the view: swapping hidden ranks behind it changes nothing
  const u = JSON.parse(JSON.stringify(t));
  const a = u.pieces.find((p) => p.id === 49), b = u.pieces.find((p) => p.id === 60);
  [a.rank, b.rank] = [b.rank, a.rank];
  assert.deepEqual(game.view(u, B), game.view(t, B));
  assert.deepEqual(botMove(game.view(u, B), B, 'hard', mulberry32(1)), botMove(game.view(t, B), B, 'hard', mulberry32(1)));
});

test('bot: sets up, plays legal moves from its own view, fast', () => {
  for (const lv of ['easy', 'medium', 'hard']) {
    let s = start();
    const rng = mulberry32(6);
    for (const id of [A, B]) s = game.apply(s, id, botMove(game.view(s, id), id, lv, rng).move, { now: 0 });
    assert.equal(s.phase, 'play');
    for (let i = 0; i < 200 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      const t0 = performance.now();
      const r = botMove(v, s.turn, lv, rng);
      assert.ok(performance.now() - t0 < 100);
      assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
      assert.equal(game.validate(s, s.turn, r.move), null);
      s = game.apply(s, s.turn, r.move, { now: i });
    }
  }
  assert.equal(botMove(game.view(ready(), A), B, 'hard'), null);
  assert.equal(botMove(null, A), null);
});

test('bot takes a revealed banner-adjacent win and the Senapati with its spy', () => {
  const s = field([[8, 0, 'N'], [0, 1, 'R'], [63, 0, 'R'], [7, 1, 'N']]);
  s.pieces.find((p) => p.id === 0).revealed = true;
  assert.deepEqual(botMove(game.view(s, A), A, 'hard', mulberry32(1)).move, mv(8, 0));
  const c = field([[40, 0, 'C'], [32, 1, 'S'], [63, 0, 'R'], [0, 1, 'R'], [7, 1, 'N']]);
  c.pieces.find((p) => p.id === 32).revealed = true;
  assert.deepEqual(botMove(game.view(c, A), A, 'hard', mulberry32(1)).move, mv(40, 32));
});

test('hard beats easy and random', () => {
  let pe = 0, pr = 0;
  const G = 16;
  for (let g = 0; g < G; g++) for (const opp of ['easy', 'random']) {
    const rng = mulberry32(100 + g);
    const hard = g % 2 ? A : B;
    let s = start();
    for (const id of [A, B]) s = game.apply(s, id, botMove(game.view(s, id), id, id === hard ? 'hard' : 'easy', rng).move, { now: 0 });
    for (let i = 0; i < 1500 && s.phase === 'play'; i++) {
      const v = game.view(s, s.turn);
      const m = s.turn === hard ? botMove(v, s.turn, 'hard', rng).move : opp === 'easy' ? botMove(v, s.turn, 'easy', rng).move : v.legal[Math.floor(rng() * v.legal.length)];
      s = game.apply(s, s.turn, m, { now: i });
    }
    const p = s.winner === hard ? 1 : s.winner ? 0 : 0.5;
    if (opp === 'easy') pe += p; else pr += p;
  }
  assert.ok(pe / G >= 0.75, `hard vs easy ${pe}/${G}`);
  assert.ok(pr / G >= 0.8, `hard vs random ${pr}/${G}`);
});

test('policy.json and the board', () => {
  const url = new URL('./policy.json', import.meta.url);
  assert.ok(fs.statSync(url).size < 60000);
  const w = JSON.parse(fs.readFileSync(url, 'utf8')).w;
  assert.equal(w.v.length, RANKS.length);
  assert.deepEqual(LAKES, [26, 29, 34, 37]);
});
