// Self-play of medium Antakshari bots: how often is the player handed a letter unable to answer it
// (with a partial vocabulary)? That rate per letter is what the hard bot steers toward.
// Writes games/antakshari/policy.json.
import fs from 'node:fs';
import rules, { OPTIONS } from '../games/antakshari/index.js';
import { botMove } from '../games/antakshari/bot.js';

let seed = 11;
const rng = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const out = {};
for (const lang of OPTIONS.lang.values) {
  const asked = {};
  const failed = {};
  for (let game = 0; game < 600; game++) {
    const category = OPTIONS.category.values[game % 4];
    const ids = [`a${game}`, `b${game}`];
    let s = rules.setup({ players: ids, options: { lang, category, lives: 1 }, rng, now: 0 });
    for (let turn = 0; turn < 120 && !s.over; turn++) {
      const id = s.turn;
      const { move } = botMove(rules.view(s, id), id, 'medium', rng, {});
      if (s.key) {
        asked[s.key] = (asked[s.key] || 0) + 1;
        if (move.type === 'pass') failed[s.key] = (failed[s.key] || 0) + 1;
      }
      s = rules.apply(s, id, move, { rng, now: turn });
    }
  }
  out[lang] = Object.fromEntries(Object.keys(asked).filter((k) => asked[k] >= 5 && failed[k]).map((k) => [k, +((failed[k] + 0.2) / (asked[k] + 4)).toFixed(3)]));
  console.log(lang, Object.keys(out[lang]).length, 'letters');
}
fs.writeFileSync(new URL('../games/antakshari/policy.json', import.meta.url), JSON.stringify(out) + '\n');
