// Anagram bot. From the tiles it can see it works out which words exist, but it only "thinks of" a
// share of them, short ones first at the easier levels, at a human pace (tools/train-anagram.mjs).
import { hashString, lengthOf, pickFrom } from '../wordkit/akshar.js';
import { solutions } from './index.js';
import policy from './policy.json' with { type: 'json' };

export function knownWords(view, botId, difficulty) {
  const level = policy[difficulty] || policy.medium;
  const lang = view.options.lang;
  const mine = new Set(view.players[botId]?.words || []);
  return solutions(view.tiles, lang).filter((w) => !mine.has(w) && hashString(`${botId}|${w}`) % 100 < level.knows * 100);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (view.over || !view.players[botId]) return { move: null, thinkMs: 2000 };
  const level = policy[difficulty] || policy.medium;
  const lang = view.options.lang;
  let list = knownWords(view, botId, difficulty);
  if (!list.length) return { move: null, thinkMs: 4000 };
  const short = Math.min(...list.map((w) => lengthOf(w, lang)));
  if (difficulty !== 'hard' && rng() < (difficulty === 'easy' ? 0.85 : 0.55)) list = list.filter((w) => lengthOf(w, lang) <= short + 1);
  const word = pickFrom(list, rng);
  const thinkMs = Math.min(6000, Math.round(level.paceMs * (0.55 + rng() * 0.9) + lengthOf(word, lang) * 120));
  return { move: { type: 'word', word }, thinkMs };
}
