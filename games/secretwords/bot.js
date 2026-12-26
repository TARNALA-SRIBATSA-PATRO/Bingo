// Secret Words bot. It reads only its own view. A word's "vector" is the set of themes it belongs to
// (words.js). The Guide picks the theme that covers most of its own words and few others; a guesser
// ranks unopened words by how well they fit its team's clues. The weights in policy.json were tuned
// by self-play (tools/train-secretwords.mjs).
import { WORDS, THEMES } from './words.js';
import { normText } from '../partykit/text.js';
import { clueProblem } from './index.js';
import policy from './policy.json' with { type: 'json' };

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

const VECTORS = WORDS.map((_, i) => THEMES.map((t, k) => (t.members.includes(i) ? k : -1)).filter((k) => k >= 0));
const LOOKUP = new Map();
THEMES.forEach((t, k) => { for (const c of [...t.en, ...t.hi]) LOOKUP.set(normText(c), k); });

const cosine = (a, b) => (a.length && b.length ? a.filter((x) => b.includes(x)).length / Math.sqrt(a.length * b.length) : 0);
function similarity(i, j) { return cosine(VECTORS[i], VECTORS[j]); }

// How strongly the clue points at bank word i, 0 to about 1.5.
export function fit(clue, i) {
  const n = normText(clue);
  const k = LOOKUP.get(n);
  if (k !== undefined) {
    const t = THEMES[k];
    if (t.members.includes(i)) return 1 + 1 / t.members.length;
    return 0.3 * Math.max(0, ...t.members.map((m) => similarity(i, m)));
  }
  const j = WORDS.findIndex((w) => normText(w.en) === n || normText(w.hi) === n);
  return j >= 0 ? similarity(i, j) : 0;
}

function guide(view, me, difficulty, rng, w) {
  const team = view.teams[me];
  const state = { cells: view.cells, open: view.open };
  const options = [];
  for (const t of THEMES) {
    const word = (view.lang === 'hi' ? t.hi : t.en).find((c) => !clueProblem(state, c));
    if (!word) continue;
    let own = 0; let score = 0;
    view.cells.forEach((c, cell) => {
      if (view.open[cell] || !t.members.includes(c)) return;
      const k = view.key[cell];
      if (k === team) { own += 1; score += 1; } else score -= k === 3 ? w.trap : k === 2 ? w.neutral : w.other;
    });
    if (!own) continue;
    options.push({ word, own, score: score + 0.02 * own - 0.005 * t.members.length });
  }
  if (!options.length) return { word: view.lang === 'hi' ? 'कुछ' : 'anything', count: 1 };
  options.sort((a, b) => b.score - a.score);
  let pickAt = 0;
  if (difficulty === 'easy') pickAt = Math.floor(rng() * options.length);
  else if (difficulty === 'medium') pickAt = Math.floor(rng() * Math.min(3, options.length));
  const o = options[pickAt];
  return { word: o.word, count: Math.min(8, difficulty === 'easy' ? 1 : o.own) };
}

function guess(view, me, difficulty, rng, w) {
  const team = view.teams[me];
  const unopened = view.cells.map((_, i) => i).filter((i) => !view.open[i]);
  const mine = view.history.filter((h) => h.team === team);
  const theirs = view.history.filter((h) => h.team !== team);
  const current = view.clue;
  const taken = view.history[view.history.length - 1]?.picks.length || 0;
  const scored = unopened.map((cell) => {
    const i = view.cells[cell];
    const now = fit(current.word, i);
    let s = now;
    if (difficulty === 'hard') {
      for (const h of mine.slice(0, -1)) s += w.memory * fit(h.word, i);
      for (const h of theirs) s -= w.avoid * fit(h.word, i);
    }
    s += rng() * (difficulty === 'easy' ? 1.6 : difficulty === 'medium' ? 0.55 : 0.05);
    return { cell, s, now };
  }).sort((a, b) => b.s - a.s);
  const best = scored[0];
  if (!best) return { type: 'pass' };
  const keen = difficulty === 'easy' ? 0 : w.threshold;
  // A clue the bot cannot connect to anything: it waits a couple of turns before risking a tap.
  const lost = difficulty !== 'easy' && taken === 0 && best.now === 0 && mine.length < 3;
  if (lost || taken >= current.count || (taken > 0 && best.now < keen)) return { type: 'pass' };
  return { type: 'tap', cell: best.cell };
}

export function botMove(view, botId, difficulty, rng, weights = policy) {
  if (!view || view.phase === 'over' || (view.left || []).includes(botId) || view.teams[botId] !== view.turn) return null;
  const isGuide = view.guides.includes(botId);
  if (view.phase === 'clue' && isGuide) {
    return { move: { type: 'clue', ...guide(view, botId, difficulty, rng, weights) }, thinkMs: between(rng, 1800, 3600) };
  }
  if (view.phase === 'guess' && !isGuide && view.clue) {
    return { move: guess(view, botId, difficulty, rng, weights), thinkMs: between(rng, 1600, 3200) };
  }
  return null;
}

export default botMove;
