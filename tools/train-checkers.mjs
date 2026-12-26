// Offline self-play training for the checkers evaluation weights.
// (1+lambda) evolution strategy: perturb the weights, play the candidate against the current
// best (alternating colours, random opening plies), keep it if it scores higher.
// Usage: node tools/train-checkers.mjs [generations=30] [games=16]
import fs from 'node:fs';
import { genMoves, applyToBoard, initialBoard, boardKey } from '../games/checkers/index.js';
import { search, DEFAULT_W } from '../games/checkers/bot.js';

const OUT = new URL('../games/checkers/policy.json', import.meta.url);
function rngOf(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Returns +1 if wA (as colour `aSide`) wins, -1 loses, 0 draw. Uses the same rules as the engine.
export function playGame(wA, wB, aSide, depth, rng, opening = 4, forced = true) {
  let board = initialBoard(), side = 1, quiet = 0;
  const seen = {};
  for (let ply = 0; ply < 220; ply++) {
    const moves = genMoves(board, side, forced);
    if (!moves.length) return side === aSide ? -1 : 1;
    let mv;
    if (ply < opening) mv = moves[Math.floor(rng() * moves.length)];
    else {
      const w = side === aSide ? wA : wB;
      mv = search(board, side, forced, w, depth, 1500, rng, 6).mv;
    }
    const man = Math.abs(board[mv.path[0]]) === 1;
    board = applyToBoard(board, mv);
    quiet = mv.caps.length || man ? 0 : quiet + 1;
    side = -side;
    const k = boardKey(board, side);
    seen[k] = (seen[k] || 0) + 1;
    if (seen[k] >= 3 || quiet >= 80) return 0;
  }
  return 0;
}

export function match(wA, wB, games, depth, seed) {
  const rng = rngOf(seed);
  let score = 0;
  for (let g = 0; g < games; g++) score += playGame(wA, wB, g % 2 ? -1 : 1, depth, rng);
  return score / games;
}

if (process.argv[1] && process.argv[1].endsWith('train-checkers.mjs')) {
  const gens = Number(process.argv[2] || 30), games = Number(process.argv[3] || 16);
  const rng = rngOf(7);
  let best = DEFAULT_W.slice();
  const scale = [8, 12, 1, 1, 1, 1, 1];
  for (let g = 0; g < gens; g++) {
    let champ = null, champScore = 0.02;
    for (let k = 0; k < 4; k++) {
      const cand = best.map((x, i) => x + (rng() - 0.5) * 2 * scale[i] * (1 - g / (gens * 1.3)));
      const s = match(cand, best, games, 3, 1000 + g * 10 + k);
      if (s > champScore) { champScore = s; champ = cand; }
    }
    if (champ) best = champ.map((x) => Math.round(x * 100) / 100);
    fs.writeFileSync(OUT, JSON.stringify({ w: best }) + "\n");
    console.log(`gen ${g + 1}: ${champ ? 'improved ' + champScore.toFixed(2) : 'kept'} ${JSON.stringify(best)}`);
  }
  fs.writeFileSync(OUT, JSON.stringify({ w: best }) + '\n');
  console.log('wrote', OUT.pathname);
}
