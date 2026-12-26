// Offline self-play tuning for the hard Vyapari bot.
// The bot is a valuation + negotiation policy with 15 weights (games/vyapari/bot.js KEYS). Training is
// a (1+1) evolution strategy over self-play: each generation perturbs the current weights, plays
// four-player games (two seats each, seats alternated) against the current weights, and keeps the
// candidate when it wins clearly more often. Games are capped at a number of turns and then decided
// by net worth, like the timed mode. Seeded, so a run is reproducible. Writes games/vyapari/policy.json.
//
//   node tools/train-vyapari.mjs [generations=60] [gamesPerGen=40] [seed=11]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game, { stepInPlace, netWorth, activeIds } from '../games/vyapari/index.js';
import { decide, DEFAULT, KEYS, RANGES } from '../games/vyapari/bot.js';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// seats: [{ difficulty, W }] or 'random'. Returns { winner, ids, state, steps }.
export function playGame(seats, rng, { maxTurns = 240, options = { length: 'classic' } } = {}) {
  const ids = seats.map((_, i) => 'p' + i);
  const s = game.setup({ players: ids, options, rng, now: 0 });
  let steps = 0;
  while (s.phase !== 'over' && steps++ < 60000) {
    if (s.turnNo >= maxTurns) break;
    const actors = game.actors(s);
    if (!actors.length) break;
    const pid = actors[0];
    const seat = seats[ids.indexOf(pid)];
    let move;
    if (seat === 'random') move = randomMove(s, pid, rng);
    else move = decide(s, pid, seat.difficulty, rng, seat.W);
    if (!move || game.validate(s, pid, move)) {
      // A bot move must always be legal; fall back to the simplest legal move and count it.
      s.illegal = (s.illegal || 0) + 1;
      move = fallback(s, pid);
    }
    stepInPlace(s, pid, move, rng, 0);
  }
  let winner = s.winner;
  if (s.phase !== 'over') {
    const alive = activeIds(s).sort((a, b) => netWorth(s, b) - netWorth(s, a));
    winner = alive[0];
  }
  return { winner, ids, state: s, steps };
}

function fallback(s, pid) {
  const tries = [{ type: 'pay' }, { type: 'roll' }, { type: 'end' }, { type: 'pass' }, { type: 'reject' }, { type: 'decline' }, { type: 'bankrupt' }];
  return tries.find((m) => !game.validate(s, pid, m));
}

// A random but legal player: for measuring the bots against a baseline.
export function randomMove(s, pid, rng) {
  const ph = s.phase;
  const r = rng();
  if (ph === 'buy') return { type: r < 0.5 && s.coins[pid] >= 0 && !game.validate(s, pid, { type: 'buy' }) ? 'buy' : 'decline' };
  if (ph === 'auction') {
    const amt = (s.auction.high || 0) + 10;
    return r < 0.3 && amt <= s.coins[pid] ? { type: 'bid', amount: amt } : { type: 'pass' };
  }
  if (ph === 'trade') return { type: r < 0.5 ? 'accept' : 'reject' };
  if (ph === 'debt') return decide(s, pid, 'easy', rng);
  if (ph === 'roll') return { type: 'roll' };
  return { type: 'end' };
}

function clamp(W) {
  const out = {};
  for (const k of KEYS) out[k] = Math.min(RANGES[k][1], Math.max(RANGES[k][0], W[k]));
  return out;
}

function perturb(W, rng, scale) {
  const out = { ...W };
  for (const k of KEYS) {
    if (rng() < 0.5) continue;
    const span = RANGES[k][1] - RANGES[k][0];
    const g = (rng() + rng() + rng() - 1.5) * 2; // roughly normal
    out[k] = W[k] + g * span * scale;
  }
  return clamp(out);
}

// Wins of `a` against `b` over n four-player games (seats a, b, a, b, rotated).
export function match(a, b, n, rng, opts) {
  let wa = 0, wb = 0;
  for (let g = 0; g < n; g++) {
    const flip = g % 2 === 1;
    const seats = flip ? [b, a, b, a] : [a, b, a, b];
    const { winner, ids } = playGame(seats, rng, opts);
    const idx = ids.indexOf(winner);
    if (idx < 0) continue;
    if (seats[idx] === a) wa++; else wb++;
  }
  return { wa, wb };
}

function train(gens, perGen, seed) {
  const rng = mulberry32(seed);
  let best = { ...DEFAULT };
  const t0 = Date.now();
  for (let g = 0; g < gens; g++) {
    const scale = 0.12 * (1 - g / gens) + 0.03;
    const cand = perturb(best, rng, scale);
    const A = { difficulty: 'hard', W: cand };
    const B = { difficulty: 'hard', W: best };
    const { wa, wb } = match(A, B, perGen, rng);
    const kept = wa > wb * 1.25 && wa + wb > perGen * 0.6;
    if (kept) best = cand;
    console.log(`gen ${g + 1}/${gens} cand ${wa} vs best ${wb}${kept ? '  kept' : ''}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  return best;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const gens = Number(process.argv[2]) || 60;
  const perGen = Number(process.argv[3]) || 40;
  const seed = Number(process.argv[4]) || 11;
  const W = train(gens, perGen, seed);
  const rounded = Object.fromEntries(KEYS.map((k) => [k, Math.round(W[k] * 1000) / 1000]));
  // Final check against the medium bot (default weights).
  const rng = mulberry32(seed + 1);
  const { wa, wb } = match({ difficulty: 'hard', W: rounded }, { difficulty: 'medium', W: DEFAULT }, 200, rng);
  console.log(`trained vs default over 200 games: ${wa} - ${wb}`);
  const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'vyapari', 'policy.json');
  fs.writeFileSync(out, JSON.stringify({ trainedWith: `train-vyapari.mjs ${gens} gens x ${perGen} games, seed ${seed}`, vsDefault: { wins: wa, losses: wb, games: 200 }, weights: rounded }, null, 1) + '\n');
  console.log('wrote', out);
}
