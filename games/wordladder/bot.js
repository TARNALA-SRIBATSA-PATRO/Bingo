// Word Ladder bot. Everything it uses is in its view (its own path, the target and the public word
// list). Hard walks a shortest route; medium and easy sometimes step sideways (tools/train-wordladder.mjs).
import { pickFrom } from '../wordkit/akshar.js';
import { graph, distances } from './index.js';
import policy from './policy.json' with { type: 'json' };

const cache = new Map();
function distTo(lang, target) {
  const key = `${lang}|${target}`;
  if (!cache.has(key)) {
    if (cache.size > 50) cache.clear();
    cache.set(key, distances(lang, target));
  }
  return cache.get(key);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  const me = view.players[botId];
  if (view.over || !me || me.done || !me.path) return { move: null, thinkMs: 2000 };
  const level = policy[difficulty] || policy.medium;
  const lang = view.options.lang;
  const path = me.path;
  const dist = distTo(lang, view.target);
  const here = path[path.length - 1];
  const think = Math.min(6000, Math.round(level.paceMs * (0.6 + rng() * 0.8)));
  const fresh = (graph(lang).next.get(here) || []).filter((w) => !path.includes(w) && dist.has(w));
  if (path.length > 1 && (!fresh.length || path.length > 24 || rng() < level.back)) return { move: { type: 'undo' }, thinkMs: think };
  if (!fresh.length) return { move: null, thinkMs: 4000 };
  const best = Math.min(...fresh.map((w) => dist.get(w)));
  const pool = rng() < level.wander ? fresh : fresh.filter((w) => dist.get(w) === best);
  return { move: { type: 'step', word: pickFrom(pool, rng) }, thinkMs: think };
}
