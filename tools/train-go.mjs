// Self-play tuning for the Go bot (games/go/bot.js). A (1+1) evolution strategy: perturb the current
// playout probabilities and tree priors, play a short match (9x9, small playout budget) of the
// candidate against the current best through the real rules, keep the candidate when it wins clearly.
// Writes games/go/policy.json. Usage: node tools/train-go.mjs [--minutes 8] [--games 16] [--seed 1]
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import game from '../games/go/index.js';
import { botMove, mulberry32 } from '../games/go/bot.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const MINUTES = arg('minutes', 8), GAMES = arg('games', 16), PLAYOUTS = arg('playouts', 150), SEED = arg('seed', 1);
const out = fileURLToPath(new URL('../games/go/policy.json', import.meta.url));
const rng = mulberry32(SEED);

const BASE = { pCapture: 0.9, pPattern: 0.8, pAvoidSA: 0.9, prEven: 10, prCap: 15, prPat: 10, prSA: 10, prNear: 4, prEmpty: 10, raveEq: 3000, expand: 2 };
const PROB = ['pCapture', 'pPattern', 'pAvoidSA'];
const SCALE = ['prCap', 'prPat', 'prSA', 'prNear', 'prEmpty', 'raveEq'];

function gauss() { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
function perturb(p) {
  const q = { ...p };
  for (const k of PROB) q[k] = Math.min(1, Math.max(0.05, +(p[k] + gauss() * 0.12).toFixed(3)));
  for (const k of SCALE) q[k] = +Math.max(k === 'raveEq' ? 200 : 0.5, p[k] * Math.exp(gauss() * 0.35)).toFixed(2);
  return q;
}

// One game; returns true when `a` wins. aBlack chooses colours.
function play(Pa, Pb, aBlack) {
  const ids = aBlack ? ['a', 'b'] : ['b', 'a'];
  let s = game.setup({ players: ids, options: { size: 9 }, now: 0 });
  let now = 0;
  while (s.phase !== 'over') {
    const id = game.actors(s)[0];
    const v = game.view(s, id);
    const r = botMove(v, id, 'hard', rng, { P: id === 'a' ? Pa : Pb, playouts: PLAYOUTS });
    s = game.validate(s, id, r.move) ? game.onDeadline(s, { now: ++now }) : game.apply(s, id, r.move, { now: ++now });
    if (s.phase === 'score' && s.moves > 400) s = game.onDeadline(s, { now });
  }
  return s.winner === 'a';
}

const t0 = Date.now();
let best = { ...BASE };
try { best = { ...BASE, ...JSON.parse(fs.readFileSync(out, 'utf8')).params }; } catch { /* first run */ }
let gens = 0, accepted = 0, games = 0;
while (Date.now() - t0 < MINUTES * 60000) {
  const cand = perturb(best);
  let wins = 0;
  for (let g = 0; g < GAMES; g++) { if (play(cand, best, g % 2 === 0)) wins++; games++; }
  gens++;
  const keep = wins >= Math.ceil(GAMES * 0.625);
  if (keep) { best = cand; accepted++; }
  console.log(`gen ${gens}: candidate won ${wins}/${GAMES}${keep ? ' -> accepted' : ''} (${((Date.now() - t0) / 1000) | 0}s)`);
}
fs.writeFileSync(out, JSON.stringify({ params: best, meta: { generations: gens, accepted, games, playouts: PLAYOUTS, minutes: MINUTES } }) + '\n');
console.log('wrote', out, JSON.stringify(best));
