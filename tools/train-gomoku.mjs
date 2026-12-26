// Offline self-play tuning of the Five in a Row pattern weights.
//
//   node tools/train-gomoku.mjs [iterations] [seconds]
//
// The bot (games/gomoku/engine.js) scores cells by line patterns; the weights (one, two, three, open3,
// four, def, dbl) decide how it trades attack against defence. This is a (1+1) evolution strategy:
// mutate the champion's weights, play the mutant against the champion in seeded self-play (both sides
// colours alternate, random 6-stone openings so games differ), and keep the mutant when it scores
// clearly better. A final report compares the tuned weights with the hand-written starting ones.
// Writes games/gomoku/policy.json (a few hundred bytes).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/gomoku/index.js';
import { chooseMove, DEFAULT_PARAMS } from '../games/gomoku/engine.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'gomoku', 'policy.json');
const ITER = Number(process.argv[2]) || 120;
const SECONDS = Number(process.argv[3]) || 300;
const SIZE = 13;
const START = { one: 2, two: 12, three: 60, open3: 420, four: 700, def: 0.9, dbl: 9000 };

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One game; returns 1 if params A win, 0 if B wins, 0.5 for a draw. A plays X when aFirst.
function play(A, B, aFirst, seed) {
  const rng = mulberry32(seed);
  const ids = aFirst ? ['a', 'b'] : ['b', 'a'];
  let s = game.setup({ players: ids, options: { size: SIZE }, now: 0 });
  const m = (SIZE / 2) | 0;
  for (let i = 0; i < 6; i++) { // random opening near the centre
    for (;;) {
      const r = m - 2 + Math.floor(rng() * 5), c = m - 2 + Math.floor(rng() * 5);
      if (!s.board[r * SIZE + c]) { s = game.apply(s, s.turn, { type: 'place', r, c }, { now: 0 }); break; }
    }
  }
  while (s.phase === 'play') {
    const id = s.turn;
    const [r, c] = chooseMove(s.board, SIZE, s.marks[id], { level: 'fast', rng, params: id === 'a' ? A : B });
    s = game.apply(s, id, { type: 'place', r, c }, { now: 0 });
  }
  return s.winner === 'a' ? 1 : s.winner === 'b' ? 0 : 0.5;
}

function match(A, B, games, seed0) {
  let pts = 0;
  for (let g = 0; g < games; g++) pts += play(A, B, g % 2 === 0, seed0 + (g >> 1));
  return pts / games;
}

let champ = { ...START };
const rng = mulberry32(20261225);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const t0 = Date.now();
let accepted = 0;
for (let it = 0; it < ITER && Date.now() - t0 < SECONDS * 1000; it++) {
  const mut = { ...champ };
  for (const k of Object.keys(mut)) if (rng() < 0.5) mut[k] *= Math.exp(0.35 * gauss());
  mut.def = Math.min(2, Math.max(0.3, mut.def));
  const score = match(mut, champ, 24, 1000 + it * 50);
  if (score >= 0.6) { champ = mut; accepted++; console.log(`iter ${it}: accepted (${score.toFixed(2)})`, fmt(champ)); }
}
function fmt(p) { return JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v * 100) / 100]))); }

const tuned = Object.fromEntries(Object.entries(champ).map(([k, v]) => [k, Math.round(v * 100) / 100]));
const vsStart = match(tuned, START, 60, 900000);
console.log(`tuned vs starting weights: ${(vsStart * 100).toFixed(0)}% points over 60 games (13x13)`);
console.log(`${accepted} accepted mutations in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
fs.writeFileSync(OUT, JSON.stringify({
  version: 1,
  trainedWith: `(1+1)-ES self-play, ${accepted} accepted mutations, tuned vs start ${(vsStart * 100).toFixed(0)}% points`,
  params: tuned,
}));
console.log(`wrote ${OUT}`, tuned, DEFAULT_PARAMS === undefined);
