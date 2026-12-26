// Self-play tuning for the Tambola bots: node tools/train-tambola.mjs
// Claiming is the only choice in the game, so the search is over how late a pattern is noticed
// (lag, in numbers called) and how often it is missed. It confirms by self-play that claiming at
// once is best (hard), then picks the easy and medium tables whose win share against hard lands
// nearest the targets. Writes games/tambola/policy.json.
import fs from 'node:fs';
import game from '../games/tambola/index.js';
import { chooseClaim } from '../games/tambola/bot.js';

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One heads-up game. All claims on a number happen before the next is drawn, so what matters
// between the two tables is the lag.
function play(tables, seed) {
  const rng = mulberry32(seed);
  let s = game.setup({ players: ['a', 'b'], options: {}, rng, now: 0 });
  for (let step = 0; step < 100 && !s.done; step++) {
    s = game.onDeadline(s, { rng, now: 0 });
    for (let again = true; again && !s.done;) {
      again = false;
      for (const [id, table] of [['a', tables[0]], ['b', tables[1]]]) {
        const move = chooseClaim(game.view(s, id), id, table);
        if (move && !game.validate(s, id, move)) { s = game.apply(s, id, move, { rng, now: 0 }); again = true; }
      }
    }
  }
  return game.result(s.done ? s : { ...s, done: true });
}

// Share of games won by `table` against `rival`, seats swapped half the time.
export function share(table, rival, games, seed = 1) {
  let won = 0;
  for (let i = 0; i < games; i++) {
    const first = i % 2 === 0;
    const r = play(first ? [table, rival] : [rival, table], seed + i);
    won += r.draw || r.winners.length === 2 ? 0.5 : r.winners[0] === (first ? 'a' : 'b') ? 1 : 0;
  }
  return won / games;
}

const HARD = { lag: [1], think: [250, 500] };
const G = 800;

console.log('lag against instant claiming (win share):');
for (const lag of [1, 2, 4]) {
  console.log(`  lag ${lag}: ${share({ lag: [...Array(lag).fill(0), 1] }, HARD, G).toFixed(3)}`);
}

// Candidate tables: notice at once with probability p, else spread over 1..k numbers, miss m.
const candidates = [];
for (const p of [0.1, 0.25, 0.4, 0.55, 0.7, 0.85]) {
  for (const k of [2, 4, 6]) {
    for (const miss of [0, 0.05, 0.15, 0.25]) {
      const rest = (1 - p - miss) / k;
      if (rest < 0) continue;
      candidates.push({ lag: [p, ...Array(k).fill(rest)].map((x) => Math.round(x * 1000) / 1000), miss });
    }
  }
}
const scored = candidates.map((c) => ({ ...c, share: share(c, HARD, 300, 5000) }));
const nearest = (target, filter) => scored.filter(filter).sort((a, b) => Math.abs(a.share - target) - Math.abs(b.share - target))[0];
const easy = nearest(0.18, (c) => c.miss >= 0.15);
const medium = nearest(0.36, (c) => c.miss <= 0.05);

const policy = {
  easy: { lag: easy.lag, think: [1500, 3200] },
  medium: { lag: medium.lag, think: [800, 1800] },
  hard: HARD,
};
fs.writeFileSync(new URL('../games/tambola/policy.json', import.meta.url), JSON.stringify(policy) + '\n');
console.log('easy', JSON.stringify(policy.easy), 'vs hard', share(policy.easy, HARD, G, 9000).toFixed(3));
console.log('medium', JSON.stringify(policy.medium), 'vs hard', share(policy.medium, HARD, G, 9000).toFixed(3));
