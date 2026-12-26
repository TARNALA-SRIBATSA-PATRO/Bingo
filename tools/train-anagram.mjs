// Calibrates the Anagram bot: for each level, self-plays solo rounds over seeded tile sets and picks
// the share of words it "knows" and its pace so a round scores close to a target fraction of all the
// points on the board. Writes games/anagram/policy.json.
import fs from 'node:fs';
import rules, { solutions, points } from '../games/anagram/index.js';
import { botMove } from '../games/anagram/bot.js';
import policy from '../games/anagram/policy.json' with { type: 'json' };

const TARGET = { easy: 0.12, medium: 0.28, hard: 0.55 };
const GRID = { easy: [0.1, 0.15, 0.25], medium: [0.25, 0.35, 0.45], hard: [0.6, 0.75, 0.85] };
const PACE = { easy: [5200, 6000], medium: [4200, 5000], hard: [3000, 3600, 4200] };

function seeded(n) { let x = n + 1; return () => { x = (x * 48271) % 2147483647; return x / 2147483647; }; }

function share(level) {
  let sum = 0;
  const N = 40;
  for (let g = 0; g < N; g++) {
    const rng = seeded(g * 7 + 3);
    let s = rules.setup({ players: ['bot'], options: {}, rng, now: 0 });
    for (let now = 0; !s.over;) {
      const { move, thinkMs } = botMove(rules.view(s, 'bot'), 'bot', level, rng);
      now += thinkMs;
      if (!move || now > s.endsAt) break;
      s = rules.apply(s, 'bot', move);
    }
    const all = solutions(s.tiles, 'en').reduce((n, w) => n + points(w, 'en'), 0);
    sum += rules.view({ ...s, over: true }, 'bot').players.bot.score / all;
  }
  return sum / N;
}

const best = {};
for (const level of Object.keys(TARGET)) {
  let found = null;
  for (const knows of GRID[level]) {
    for (const paceMs of PACE[level]) {
      policy[level] = { knows, paceMs };
      const off = Math.abs(share(level) - TARGET[level]);
      if (!found || off < found.off) found = { knows, paceMs, off };
    }
  }
  best[level] = { knows: found.knows, paceMs: found.paceMs };
  policy[level] = best[level];
  console.log(level, JSON.stringify(best[level]), 'share', share(level).toFixed(3));
}
fs.writeFileSync(new URL('../games/anagram/policy.json', import.meta.url), JSON.stringify(best) + '\n');
