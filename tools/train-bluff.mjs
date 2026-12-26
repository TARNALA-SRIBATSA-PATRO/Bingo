// Offline self-play training for the Bluff bot.
//
//   node tools/train-bluff.mjs [generations]
//
// The bot (games/bluff/bot.js) decides calls and plays with small linear scores over counting
// features. This searches those parameters with the cross-entropy method: each generation samples
// candidates around the current mean and plays each in 3 to 5 player games against a field of the
// current champion, the untrained defaults and the easy bot (seats rotated). Fitness is the
// candidate's win rate. Writes games/bluff/policy.json and prints win rates over 200 games each:
// hard vs easy and hard vs random (one hard bot against two opponents of that kind).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import game from '../games/bluff/index.js';
import { chooseMove, randomMove, botMove, PARAMS, DEFAULT_P } from '../games/bluff/bot.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'games', 'bluff', 'policy.json');
const GENS = Number(process.argv[2]) || 10;
const POP = 14, ELITE = 4, GAMES = 100;

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// brain: { p } (parameters), 'easy', 'medium', 'hard' or 'random'.
function decide(brain, view, id, r) {
  if (brain === 'random') return randomMove(view, id, r);
  if (typeof brain === 'string') return botMove(view, id, brain, r)?.move ?? null;
  return chooseMove(view, id, brain.p, r, 0);
}

// Plays one game; returns the winner's seat index, or -1 when it hit the safety cap.
export function playGame(brains, seed, opts = {}) {
  const r = mulberry32(seed);
  const ids = brains.map((_, i) => 'p' + i);
  let s = game.setup({ players: ids, options: opts, rng: r, now: 0 });
  let now = 0;
  for (let step = 0; step < 6000 && s.phase !== 'over'; step++) {
    now += 1000;
    if (s.phase === 'reveal') { s = game.onDeadline(s, { rng: r, now }); continue; }
    if (s.phase === 'call') {
      // Ask every possible caller, starting after the player; the first call wins.
      const by = s.pending.by;
      const i0 = ids.indexOf(by);
      let called = null;
      for (let k = 1; k < ids.length && !called; k++) {
        const id = ids[(i0 + k) % ids.length];
        if (!s.players.includes(id)) continue;
        const mv = decide(brains[ids.indexOf(id)], game.view(s, id), id, r);
        if (mv && mv.type === 'call') called = id;
      }
      s = called ? game.apply(s, called, { type: 'call', play: s.pending.id }, { rng: r, now }) : game.onDeadline(s, { rng: r, now });
      continue;
    }
    const id = s.turn;
    const mv = decide(brains[ids.indexOf(id)], game.view(s, id), id, r);
    s = mv ? game.apply(s, id, mv, { rng: r, now }) : game.onDeadline(s, { rng: r, now });
  }
  if (s.phase !== 'over' || s.endReason === 'cap') return -1;
  return ids.indexOf(s.winner);
}

// Win rate of `cand` against a field of opponents (seat rotated, 3 to 5 players).
export function evaluate(cand, field, seed0, games) {
  let wins = 0;
  const r = mulberry32(seed0);
  for (let g = 0; g < games; g++) {
    const n = 3 + (g % 3);
    const seat = Math.floor(r() * n);
    const brains = [];
    for (let i = 0, k = 0; i < n; i++) brains.push(i === seat ? cand : field[(g + k++) % field.length]);
    const w = playGame(brains, seed0 * 7919 + g, { decks: n >= 5 && r() < 0.5 ? 2 : 1 });
    if (w === seat) wins++;
  }
  return wins / games;
}

function main() {
  const t0 = Date.now();
  const rng = mulberry32(20261225);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  let mean = { ...DEFAULT_P };
  let sd = Object.fromEntries(PARAMS.map((k) => [k, 1.2]));
  let champion = { p: { ...DEFAULT_P } };
  let champFit = -1;
  for (let gen = 0; gen < GENS; gen++) {
    const field = [champion, { p: DEFAULT_P }, 'easy'];
    const cands = [];
    for (let i = 0; i < POP; i++) {
      const p = {};
      for (const k of PARAMS) p[k] = +(mean[k] + (i === 0 ? 0 : sd[k] * gauss())).toFixed(3);
      cands.push({ p, fit: evaluate({ p }, field, 1000 + gen * 100, GAMES) });
    }
    cands.sort((a, b) => b.fit - a.fit);
    const elite = cands.slice(0, ELITE);
    for (const k of PARAMS) {
      const m = elite.reduce((a, c) => a + c.p[k], 0) / ELITE;
      const v = elite.reduce((a, c) => a + (c.p[k] - m) ** 2, 0) / ELITE;
      mean[k] = m;
      sd[k] = Math.max(0.15, 0.6 * sd[k] + 0.4 * Math.sqrt(v));
    }
    // Re-check the best candidate on fresh games against the same field before crowning it.
    const best = elite[0];
    const check = evaluate(best, field, 50000 + gen, GAMES * 2);
    const champCheck = evaluate(champion, field, 50000 + gen, GAMES * 2);
    if (check > champCheck) { champion = { p: best.p }; champFit = check; }
    console.log(`gen ${gen + 1}/${GENS}  best ${best.fit.toFixed(3)}  check ${check.toFixed(3)} vs champion ${champCheck.toFixed(3)}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  const vsEasy = evaluateField(champion, 'easy', 777, 200);
  const vsRandom = evaluateField(champion, 'random', 778, 200);
  const vsDefault = evaluateField(champion, { p: DEFAULT_P }, 779, 200);
  const out = { p: champion.p, trained: { gens: GENS, fitness: +champFit.toFixed(3), vsEasy, vsRandom, vsDefault, seats: 3 } };
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log(`wrote ${OUT}`, out.trained, `${((Date.now() - t0) / 1000).toFixed(0)}s`);
}

// One candidate against two copies of `other` in 3-player games, seat rotated. Baseline is 1/3.
export function evaluateField(cand, other, seed0, games) {
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 3;
    const brains = [other, other, other];
    brains[seat] = cand;
    if (playGame(brains, seed0 * 7919 + g) === seat) wins++;
  }
  return +(wins / games).toFixed(3);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
