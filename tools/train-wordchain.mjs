// Self-play for the Word Chain hard bot: learns how "hard to continue" each ending letter is.
// Plays many 2-player games between random full-vocabulary players, and for every word records
// whether the player who played it went on to win. The per-letter win rate (centred on 0.5) is
// saved to games/wordchain/policy.json: positive = ending on this letter tends to win.
// Run: node tools/train-wordchain.mjs [games=3000]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import rules from '../games/wordchain/index.js';
import { candidates } from '../games/wordchain/bot.js';
import { lastKey } from '../games/wordchain/lang.js';
import { loadDict } from '../games/wordchain/dict.js';

function rngFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function selfPlay(lang, games, seed = 1) {
  const rng = rngFrom(seed);
  const stat = {};
  for (let g = 0; g < games; g++) {
    let s = rules.setup({ players: ['a', 'b'], options: { language: lang, lives: 2, time: 10 }, now: 0 });
    const made = [];
    let guard = 0;
    while (!s.over && guard++ < 400) {
      const view = rules.view(s);
      const c = candidates(view, 'hard');
      if (!c.length || rng() < 0.08) { s = rules.onDeadline(s, { now: 0 }); continue; }
      const w = c[Math.floor(rng() * c.length)];
      const who = s.turn;
      s = rules.apply(s, who, { type: 'word', text: w }, { now: 0 });
      // The letter actually handed on (a dead-end last letter falls back, see chainKey).
      made.push([who, s.key || lastKey(w, lang)]);
    }
    for (const [who, k] of made) {
      const e = stat[k] || (stat[k] = { n: 0, w: 0 });
      e.n++; if (s.winner === who) e.w++;
    }
  }
  const table = {};
  for (const [k, e] of Object.entries(stat)) if (e.n >= 30) table[k] = Math.round((e.w / e.n - 0.5) * 1000) / 1000;
  return table;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const games = Number(process.argv[2]) || 3000;
  await Promise.all([loadDict('en'), loadDict('hi')]);
  const out = { en: selfPlay('en', games, 11), hi: selfPlay('hi', games, 12) };
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../games/wordchain/policy.json');
  writeFileSync(file, JSON.stringify(out));
  console.log('letters learned', Object.keys(out.en).length, Object.keys(out.hi).length);
  console.log('en', JSON.stringify(out.en));
}
