// Offline tuning for the hard Ludo bot (games/ludo/bot.js hardChoice, a 1-ply position value).
// Seeded coordinate search over the value parameters: each candidate plays the medium bot heads-up
// (seats alternate) and two-against-two in four-player games (seats rotate), on the same seeds as
// the current best (common random numbers); a change is kept when it wins clearly more.
// Reproducible. Writes games/ludo/policy.json.
//
//   node tools/train-ludo.mjs [gamesPerEval=1500] [seed=7]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game, { stepInPlace, simpleChoice } from '../games/ludo/index.js';
import { hardChoice, mediumChoice, PARAMS, DEFAULT_PARAMS } from '../games/ludo/bot.js';

const GAMES = Number(process.argv[2]) || 1500;
const SEED = Number(process.argv[3]) || 7;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plays one game; `pick(state, pid, legal)` returns a token. Returns the final state.
export function playGame(pickers, rng, options = {}) {
  const ids = pickers.map((_, i) => 'p' + i);
  const s = game.setup({ players: ids, options, rng, now: 0 });
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 20000) {
    const pid = s.turn;
    if (s.phase === 'roll') { stepInPlace(s, pid, { type: 'roll' }, rng); continue; }
    const token = pickers[ids.indexOf(pid)](s, pid, s.legal);
    stepInPlace(s, pid, { type: 'move', token }, rng);
  }
  return s;
}

const randomPick = (rng) => (s, pid, legal) => legal[Math.floor(rng() * legal.length)];
const heuristicPick = (s, pid, legal) => simpleChoice(s, pid, legal, s.die);
const mediumPick = (s, pid, legal) => mediumChoice(s, pid, legal, s.die);
const hardPick = (p) => (s, pid, legal) => hardChoice(s, pid, legal, s.die, p);

// Share of games won by `A` against `B`: heads-up (seats alternate) and 2 v 2 (seats rotate).
export function versus(A, B, games, seed) {
  const rng = mulberry32(seed);
  let w2 = 0, w4 = 0;
  for (let g = 0; g < games; g++) {
    const k = g % 2;
    if (playGame(k ? [B, A] : [A, B], rng).winner === 'p' + k) w2++;
    const wi = playGame(k ? [B, A, B, A] : [A, B, A, B], rng).winner;
    if (wi && Number(wi.slice(1)) % 2 === k) w4++;
  }
  return { heads: w2 / games, teams: w4 / games };
}

function tune() {
  let best = { ...DEFAULT_PARAMS };
  const score = (p) => { const r = versus(hardPick(p), mediumPick, GAMES, SEED); return (r.heads + r.teams) / 2; };
  let bestS = score(best);
  console.log('start', bestS.toFixed(3));
  for (let round = 0; round < 2; round++) {
    for (const k of PARAMS) {
      for (const m of [0.5, 0.75, 1.33, 2]) {
        const cand = { ...best, [k]: Math.round(best[k] * m * 1000) / 1000 };
        const s = score(cand);
        if (s > bestS + 0.005) { bestS = s; best = cand; console.log(`${k} x${m}`, s.toFixed(3)); }
      }
    }
  }
  return best;
}

// Win rate of the hard bot in seat rotation against `oppMaker` opponents.
export function evaluate(p, oppMaker, n, games, seed) {
  const rng = mulberry32(seed);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % n;
    const pickers = [];
    for (let i = 0; i < n; i++) pickers.push(i === seat ? hardPick(p) : oppMaker(rng));
    if (playGame(pickers, rng, {}).winner === 'p' + seat) wins++;
  }
  return wins / games;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const t0 = Date.now();
  const p = tune();
  const r = (x) => Math.round(x * 1000) / 1000;
  const vm = versus(hardPick(p), mediumPick, 3000, 999);
  const evals = {
    vsRandom4: evaluate(p, (rng) => randomPick(rng), 4, 2000, 101),
    vsHeuristic4: evaluate(p, () => heuristicPick, 4, 2000, 202),
    vsHeuristic2: evaluate(p, () => heuristicPick, 2, 2000, 303),
    vsMediumHeads: vm.heads,
    vsMedium2v2: vm.teams,
  };
  console.log('eval', evals, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const out = {
    version: 2,
    method: 'seeded coordinate search of a 1-ply position value against the medium bot',
    gamesPerEval: GAMES, seed: SEED,
    params: p,
    eval: Object.fromEntries(Object.entries(evals).map(([k, x]) => [k, r(x)])),
  };
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'games', 'ludo', 'policy.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
  console.log('wrote', file);
}
