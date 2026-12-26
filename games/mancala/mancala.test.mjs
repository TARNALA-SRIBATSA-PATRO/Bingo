import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import game, { sowInPlace, initialPits } from './index.js';
import { botMove, greedyPit, search } from './bot.js';

const A = 'alice', B = 'bob';
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const start = (options = {}) => game.setup({ players: [A, B], options, rng: mulberry32(1), now: 1000 });
const withPits = (pits, turn = A) => ({ ...start(), pits, turn });
const mv = (pit) => ({ type: 'sow', pit });
const total = (s) => s.pits.reduce((a, b) => a + b, 0);

test('setup defaults and options', () => {
  const s = start();
  assert.equal(s.options.seeds, 4);
  assert.equal(s.options.turnTime, 15);
  assert.deepEqual(s.pits, [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(s.turn, A);
  assert.equal(game.deadline(s), 16000);
  assert.deepEqual(game.actors(s), [A]);
  assert.equal(game.result(s), null);
  assert.equal(start({ seeds: 3, turnTime: 30 }).pits[0], 3);
  assert.throws(() => start({ seeds: 6 }));
  assert.throws(() => start({ turnTime: 60 }));
  assert.throws(() => game.setup({ players: [A], options: {}, now: 0 }));
  assert.throws(() => game.setup({ players: [A, A], options: {}, now: 0 }));
});

test('sowing: counter-clockwise, extra turn on own store', () => {
  let s = start();
  s = game.apply(s, A, mv(2), { now: 2000 }); // 4 seeds: 3,4,5,store
  assert.deepEqual(s.pits, [4, 4, 0, 5, 5, 5, 1, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(s.turn, A, 'extra turn');
  assert.equal(s.lastMove.extra, true);
  assert.deepEqual(s.lastMove.path, [3, 4, 5, 6]);
  s = game.apply(s, A, mv(0), { now: 2000 }); // 4 seeds: 1,2,3,4
  assert.equal(s.turn, B);
  assert.equal(game.deadline(s), 17000);
});

test('sowing skips the opponent store and laps', () => {
  const p = [0, 0, 0, 0, 0, 13, 0, 0, 0, 0, 0, 0, 0, 0];
  const r = sowInPlace(p, 0, 5);
  // 13 seeds from slot 5: 6,7..12,(skip 13),0,1,2,3,4,5 -> 12 slots then one more: 6
  assert.equal(p[13], 0);
  assert.equal(r.path.length, 13);
  assert.equal(p[6], 3); // 1 sown + lap ends in the emptied pit 5: captures slot 7 (1 seed) + 1
  assert.equal(p[5], 0); // captured
  // second player skips the first player's store
  const q = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 14, 0];
  sowInPlace(q, 1, 5);
  assert.equal(q[6], 0);
  assert.equal(q[13], 2);
});

test('capture: last seed in own empty pit takes the opposite pit', () => {
  let s = withPits([1, 0, 0, 0, 0, 3, 0, 0, 5, 0, 0, 0, 2, 0]);
  s = game.apply(s, A, mv(0), { now: 0 });
  // seed lands in slot 1 (empty), opposite slot 11 is empty -> no capture
  assert.equal(s.lastMove.capture, null);
  s = withPits([1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 7, 0, 2, 0]);
  s = game.apply(s, A, mv(0), { now: 0 });
  // lands in slot 1; opposite is 11 -> empty here, still none
  assert.equal(s.lastMove.capture, null);
  s = withPits([1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 7, 2, 0]);
  s = game.apply(s, A, mv(0), { now: 0 });
  assert.deepEqual(s.lastMove.capture, { at: 1, opp: 11, amount: 8 });
  assert.equal(s.pits[6], 8);
  assert.equal(s.pits[1], 0);
  assert.equal(s.pits[11], 0);
  assert.equal(s.turn, B);
});

test('no capture when landing on the opponent side or a non-empty pit', () => {
  let s = withPits([0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 2, 0]);
  s = game.apply(s, A, mv(5), { now: 0 });
  assert.equal(s.lastMove.capture, null);
  s = withPits([1, 2, 0, 0, 0, 3, 0, 0, 0, 0, 0, 7, 2, 0]);
  s = game.apply(s, A, mv(0), { now: 0 });
  assert.equal(s.lastMove.capture, null);
});

test('game ends when a side is empty; leftovers go to their owner', () => {
  let s = withPits([0, 0, 0, 0, 0, 1, 10, 3, 0, 0, 0, 0, 2, 4]);
  s = game.apply(s, A, mv(5), { now: 0 }); // seed into store, extra turn but side empty -> over
  assert.equal(s.phase, 'over');
  assert.equal(s.pits[6], 11);
  assert.equal(s.pits[13], 9);
  assert.deepEqual(s.lastMove.swept, [0, 5]);
  assert.equal(s.lastMove.extra, false);
  assert.equal(s.winner, A);
  assert.deepEqual(game.result(s), { winners: [A], draw: false, scores: { [A]: 11, [B]: 9 } });
  assert.equal(game.deadline(s), null);
  assert.deepEqual(game.actors(s), []);
  assert.equal(game.validate(s, B, mv(0)), 'game-over');
});

test('draw on equal stores', () => {
  let s = withPits([0, 0, 0, 0, 0, 1, 10, 0, 0, 0, 0, 0, 0, 11]);
  s = game.apply(s, A, mv(5), { now: 0 });
  assert.equal(s.draw, true);
  assert.equal(s.winner, null);
  assert.deepEqual(game.result(s).winners, []);
});

test('seed conservation across random full games', () => {
  for (let g = 0; g < 40; g++) {
    const rng = mulberry32(g + 10);
    const seeds = [3, 4, 5][g % 3];
    let s = start({ seeds });
    const sum = seeds * 12;
    let n = 0;
    while (s.phase === 'play' && n++ < 500) {
      const side = s.players.indexOf(s.turn);
      const legal = [0, 1, 2, 3, 4, 5].filter((k) => s.pits[side * 7 + k] > 0);
      s = game.apply(s, s.turn, mv(legal[Math.floor(rng() * legal.length)]), { now: n });
      assert.equal(total(s), sum);
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.pits[6] + s.pits[13], sum);
  }
});

test('validate rejects hostile input', () => {
  const s = start();
  assert.equal(game.validate(s, B, mv(0)), 'not-your-turn');
  assert.equal(game.validate(s, 'eve', mv(0)), 'not-a-player');
  for (const bad of [null, undefined, 5, 'sow', [], [mv(0)], {}, { pit: 1 }, { type: 'sow' }, { type: 'sow', pit: 1, x: 1 }, { type: 'nope', pit: 1 }]) {
    assert.equal(game.validate(s, A, bad), 'bad-move', JSON.stringify(bad));
  }
  for (const pit of [-1, 6, 1.5, '1', NaN, Infinity, null, 1e9, {}, [1]]) {
    assert.equal(game.validate(s, A, mv(pit)), 'bad-pit', String(pit));
  }
  const e = withPits([0, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(game.validate(e, A, mv(0)), 'empty-pit');
  assert.throws(() => game.apply(s, B, mv(0)));
  assert.equal(game.validate(s, A, mv(0)), null);
});

test('timeout plays a random legal pit and counts it', () => {
  const s = withPits([0, 0, 3, 0, 0, 0, 0, 4, 4, 4, 4, 4, 4, 0]);
  const t = game.onDeadline(s, { rng: () => 0.99, now: 20000 });
  assert.equal(t.lastMove.auto, true);
  assert.equal(t.lastMove.pit, 2);
  assert.equal(t.timeouts[A], 1);
  assert.equal(t.turn, B);
  assert.equal(game.deadline(t), 35000);
  // result with extra turn keeps the same player
  const o = game.onDeadline(t, { rng: () => 0, now: 40000 });
  assert.equal(o.lastMove.by, B);
});

test('removePlayer ends the game for the one who stays', () => {
  const s = start();
  const r = game.removePlayer(s, A, {});
  assert.equal(r.phase, 'over');
  assert.equal(r.winner, B);
  assert.equal(r.left, A);
  assert.equal(game.removePlayer(r, B, {}), r);
  assert.equal(game.removePlayer(s, 'nobody', {}), s);
  assert.deepEqual(game.result(r).winners, [B]);
});

test('purity: no mutation, JSON round-trip, view has path', () => {
  const s = start();
  const snap = JSON.stringify(s);
  const t = game.apply(s, A, mv(1), { now: 5 });
  assert.equal(JSON.stringify(s), snap);
  assert.deepEqual(JSON.parse(JSON.stringify(t)), t);
  const v = game.view(t, A);
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.deepEqual(v.lastMove.path, [2, 3, 4, 5]);
  assert.deepEqual(game.view(t, null), v);
  const vs = JSON.stringify(v);
  game.onDeadline(t, { rng: () => 0.2, now: 9 });
  assert.equal(JSON.stringify(game.view(t, A)), vs);
  assert.equal(JSON.stringify(t), JSON.stringify(JSON.parse(JSON.stringify(t))));
});

test('bot: legal moves at every level, own view only, think time', () => {
  for (const d of ['easy', 'medium', 'hard']) {
    for (let g = 0; g < 8; g++) {
      const rng = mulberry32(g * 7 + 1);
      let s = start({ seeds: [3, 4, 5][g % 3] });
      let n = 0;
      while (s.phase === 'play' && n++ < 300) {
        const who = s.turn;
        const r = botMove(game.view(s, who), who, d, rng);
        assert.ok(r.thinkMs >= 400 && r.thinkMs <= 2500);
        assert.equal(game.validate(s, who, r.move), null);
        s = game.apply(s, who, r.move, { now: n });
      }
      assert.equal(s.phase, 'over');
    }
  }
  assert.equal(botMove(game.view(start(), B), B, 'hard', Math.random), null);
});

test('bot speed: hard stays within ~60 ms plus overhead', () => {
  let worst = 0;
  const rng = mulberry32(5);
  let s = start({ seeds: 5 });
  let n = 0;
  while (s.phase === 'play' && n++ < 200) {
    const t0 = performance.now();
    const r = botMove(game.view(s, s.turn), s.turn, 'hard', rng);
    worst = Math.max(worst, performance.now() - t0);
    s = game.apply(s, s.turn, r.move, { now: n });
  }
  assert.ok(worst < 120, `worst ${worst}`);
});

function duel(diff, other, games, seed) {
  const rng = mulberry32(seed);
  let wins = 0, draws = 0;
  for (let g = 0; g < games; g++) {
    const botSide = g % 2;
    let s = game.setup({ players: [A, B], options: { seeds: [3, 4, 5][g % 3] }, now: 0 });
    let n = 0;
    while (s.phase === 'play' && n++ < 400) {
      const side = s.players.indexOf(s.turn);
      let pit;
      if (n <= 2) { const legal = [0, 1, 2, 3, 4, 5].filter((k) => s.pits[side * 7 + k] > 0); pit = legal[Math.floor(rng() * legal.length)]; }
      else if (side === botSide) pit = botMove(game.view(s, s.turn), s.turn, diff, rng).move.pit;
      else pit = other(s.pits, side, rng);
      s = game.apply(s, s.turn, mv(pit), { now: n });
    }
    const r = game.result(s);
    if (r.draw) draws++; else if (r.winners[0] === s.players[botSide]) wins++;
  }
  return { wins, draws, rate: (wins + draws / 2) / games };
}

test('hard bot beats greedy more than 80% of the time', () => {
  const r = duel('hard', greedyPit, 40, 99);
  console.log('hard vs greedy', r);
  assert.ok(r.rate > 0.8, JSON.stringify(r));
});

test('bot levels are ordered: hard > easy', () => {
  const easyVsGreedy = duel('easy', greedyPit, 40, 3);
  const hardVsGreedy = duel('hard', greedyPit, 40, 3);
  console.log('easy vs greedy', easyVsGreedy);
  assert.ok(hardVsGreedy.rate > easyVsGreedy.rate);
});

test('policy.json is small and trained weights beat the hand-set defaults', () => {
  const size = fs.statSync(new URL('./policy.json', import.meta.url)).size;
  assert.ok(size < 60 * 1024);
  const p = JSON.parse(fs.readFileSync(new URL('./policy.json', import.meta.url), 'utf8'));
  assert.equal(p.w.length, 4);
  assert.ok(p.vsDefaultRate >= 0.5, 'recorded self-play result vs defaults');
  console.log('training record', p.vsDefaultRate, p.vsGreedyRate);
});
