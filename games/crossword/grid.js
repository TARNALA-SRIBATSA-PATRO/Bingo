// Small crossword generator: words from the clue bank are laid on a size x size board so that they
// cross, never touch side by side and never run into each other. Many random layouts are tried and
// the fullest wins. Pure and deterministic for a given rng.
import { split, normalize, shuffle } from '../wordkit/akshar.js';
import EN from './bank-en.js';
import HI from './bank-hi.js';

const cache = {};
export function bank(lang) {
  if (!cache[lang]) {
    const seen = new Set();
    const list = [];
    for (const line of (lang === 'hi' ? HI : EN).trim().split('\n')) {
      const [w, clue] = line.split('|');
      const word = normalize(w, lang);
      if (seen.has(word)) continue;
      seen.add(word);
      list.push({ word, clue: clue.trim(), letters: split(word, lang) });
    }
    cache[lang] = list;
  }
  return cache[lang];
}

// `taken` holds, per direction, the cells already part of a word that way: no two words may share a
// stretch in the same direction.
function fits(cells, taken, size, letters, r, c, down) {
  const dr = down ? 1 : 0;
  const dc = down ? 0 : 1;
  const n = letters.length;
  if (r < 0 || c < 0 || r + dr * (n - 1) >= size || c + dc * (n - 1) >= size) return 0;
  const at = (y, x) => (y >= 0 && y < size && x >= 0 && x < size ? cells[y * size + x] : null);
  if (at(r - dr, c - dc) || at(r + dr * n, c + dc * n)) return 0;
  let crossings = 0;
  for (let i = 0; i < n; i++) {
    const y = r + dr * i;
    const x = c + dc * i;
    const have = at(y, x);
    if (have) {
      if (have !== letters[i] || taken[down ? 1 : 0].has(y * size + x)) return 0;
      crossings += 1;
    } else if (at(y - dc, x - dr) || at(y + dc, x + dr)) return 0;
  }
  return crossings < n ? crossings : 0;
}

function layout(pool, size, target, rng) {
  const cells = new Array(size * size).fill(null);
  const placed = [];
  const taken = [new Set(), new Set()];
  const put = (item, r, c, down) => {
    item.letters.forEach((ch, i) => {
      const at = (r + (down ? i : 0)) * size + c + (down ? 0 : i);
      cells[at] = ch;
      taken[down ? 1 : 0].add(at);
    });
    placed.push({ ...item, r, c, down });
  };
  const order = shuffle(pool, rng);
  const first = order.find((x) => x.letters.length >= Math.min(4, size)) || order[0];
  put(first, 0, Math.floor(rng() * (size - first.letters.length + 1)), false);
  for (let pass = 0; pass < 2 && placed.length < target; pass++) {
    for (const item of order) {
      if (placed.length >= target) break;
      if (placed.some((p) => p.word === item.word)) continue;
      let best = null;
      let bestScore = 0;
      // Cross an existing letter.
      for (const p of placed) {
        const down = !p.down;
        for (let i = 0; i < p.letters.length; i++) {
          for (let j = 0; j < item.letters.length; j++) {
            if (item.letters[j] !== p.letters[i]) continue;
            const r = down ? p.r - j : p.r + i;
            const c = down ? p.c + i : p.c - j;
            const x = fits(cells, taken, size, item.letters, r, c, down);
            const sc = x ? x + rng() * 0.5 : 0;
            if (sc > bestScore) { bestScore = sc; best = [r, c, down]; }
          }
        }
      }
      if (best) put(item, ...best);
    }
  }
  return { cells, placed };
}

export function generate(lang, size, rng) {
  const pool = bank(lang).filter((x) => x.letters.length >= 2 && x.letters.length <= size);
  const target = size === 9 ? 14 : 9;
  const enough = size === 9 ? 11 : lang === 'hi' ? 6 : 7;
  let best = null;
  for (let t = 0; t < 60; t++) {
    const g = layout(pool, size, target, rng);
    const worth = g.placed.length * 10 + g.cells.filter(Boolean).length;
    if (!best || worth > best.worth) best = { ...g, worth };
    if (t >= 6 && best.placed.length >= enough) break;
  }
  // Number the starting cells left to right, top to bottom.
  const starts = [...new Set(best.placed.map((p) => p.r * size + p.c))].sort((a, b) => a - b);
  const entries = best.placed.map((p) => ({
    n: starts.indexOf(p.r * size + p.c) + 1,
    down: p.down,
    cells: p.letters.map((_, i) => (p.r + (p.down ? i : 0)) * size + p.c + (p.down ? 0 : i)),
    clue: p.clue,
  })).sort((a, b) => Number(a.down) - Number(b.down) || a.n - b.n);
  return { solution: best.cells, entries };
}
