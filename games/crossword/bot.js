// Crossword bot. It reads the clues like anyone: it "knows" a share of them (more when harder) and,
// for the rest, can guess once the crossing letters leave only one word that fits the clue's length.
// It only sees its own grid (the shared one when playing together), and writes one letter at a time.
import { hashString, pickFrom } from '../wordkit/akshar.js';
import { bank } from './grid.js';
import policy from './policy.json' with { type: 'json' };

export function answersFor(view, botId, difficulty) {
  const lang = view.options.lang;
  const level = policy[difficulty] || policy.medium;
  const list = bank(lang);
  return view.entries.map((e) => {
    const hit = list.find((x) => x.clue === e.clue);
    if (hit && hit.letters.length === e.cells.length && hashString(`${botId}|${e.clue}`) % 100 < level.knows * 100) return hit.letters;
    // From the crossings: at least half filled and only one bank word fits.
    const have = e.cells.map((i) => view.cells[i]);
    if (have.filter(Boolean).length * 2 < have.length) return null;
    const match = list.filter((x) => x.letters.length === have.length && have.every((ch, i) => !ch || ch === x.letters[i]));
    return match.length === 1 ? match[0].letters : null;
  });
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (view.over || !view.cells) return { move: null, thinkMs: 2000 };
  const level = policy[difficulty] || policy.medium;
  const known = answersFor(view, botId, difficulty);
  const todo = [];
  view.entries.forEach((e, k) => {
    if (!known[k]) return;
    // Empty cells first; wrong letters are only noticed once a word it knows disagrees.
    const i = e.cells.findIndex((c, j) => view.cells[c] !== known[k][j] && !view.fixed.includes(c) && (!view.cells[c] || difficulty === 'hard'));
    if (i >= 0) todo.push({ entry: k, cell: e.cells[i], ch: known[k][i], started: e.cells.some((c) => view.cells[c]) });
  });
  const think = Math.min(6000, Math.round(level.paceMs * (0.6 + rng() * 0.8)));
  if (todo.length) {
    const next = todo.find((t) => t.started) || pickFrom(todo, rng);
    return { move: { type: 'set', cell: next.cell, ch: next.ch }, thinkMs: think };
  }
  if (view.helps > 0) {
    const cells = view.block.map((b, i) => (!b && !view.cells[i] ? i : -1)).filter((i) => i >= 0);
    if (cells.length) return { move: { type: 'reveal', cell: pickFrom(cells, rng) }, thinkMs: 6000 };
  }
  return { move: null, thinkMs: 4000 };
}
