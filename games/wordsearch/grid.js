// Seeded grid building, plus the straight-line helpers the rules, board and bot share.
import { WORDS } from './words.js';
import { cellsOf } from './letters.js';

export const SIZES = {
  small: { n: 8, words: 6, dirs: [[1, 0], [0, 1], [1, 1]] },
  medium: { n: 10, words: 8, dirs: [[1, 0], [0, 1], [1, 1], [1, -1]] },
  large: { n: 12, words: 10, dirs: [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]] },
};
export const THEMES = ['mixed', 'animals', 'food', 'nature', 'sport'];
const ALL_DIRS = SIZES.large.dirs;

// Cell indices on the straight line from one cell to another, or null if they are not in line.
export function line(from, to, n) {
  const x0 = from % n;
  const y0 = Math.floor(from / n);
  const dx = (to % n) - x0;
  const dy = Math.floor(to / n) - y0;
  if (dx && dy && Math.abs(dx) !== Math.abs(dy)) return null;
  const len = Math.max(Math.abs(dx), Math.abs(dy));
  const out = [];
  for (let k = 0; k <= len; k += 1) out.push((y0 + Math.sign(dy) * k) * n + x0 + Math.sign(dx) * k);
  return out;
}

export const read = (grid, cells) => cells.map((i) => grid[i]).join('');

// The word this selection spells (either way round), or null.
export function wordAt(grid, n, words, from, to) {
  const cells = line(from, to, n);
  if (!cells || cells.length < 2) return null;
  const a = read(grid, cells);
  const b = read(grid, [...cells].reverse());
  return words.find((w) => w.text === a || w.text === b)?.text ?? null;
}

// Every place a word can be read: [{ from, to }].
export function findAll(grid, n, cells) {
  const out = [];
  const seen = new Set();
  for (let i = 0; i < n * n; i += 1) {
    if (grid[i] !== cells[0]) continue;
    for (const [dx, dy] of ALL_DIRS) {
      let x = i % n;
      let y = Math.floor(i / n);
      let k = 1;
      for (; k < cells.length; k += 1) {
        x += dx; y += dy;
        if (x < 0 || y < 0 || x >= n || y >= n || grid[y * n + x] !== cells[k]) break;
      }
      if (k === cells.length) {
        const to = y * n + x;
        const key = [i, to].sort((a, b) => a - b).join(':');
        if (!seen.has(key)) { seen.add(key); out.push({ from: i, to }); }
      }
    }
  }
  return out;
}

function shuffled(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pool(lang, theme, n) {
  const lists = WORDS[lang];
  const text = theme === 'mixed' ? Object.values(lists).join(' ') : lists[theme];
  return [...new Set(text.normalize('NFC').split(' '))]
    .map((w) => ({ cells: cellsOf(w, lang) }))
    .filter((w) => w.cells.length >= (lang === 'hi' ? 2 : 3) && w.cells.length <= n);
}

const hides = (a, b) => {
  const x = a.cells.join('');
  const back = [...a.cells].reverse().join('');
  const y = b.cells.join('');
  return y.includes(x) || y.includes(back);
};

function tryBuild(size, candidates, rng) {
  const { n, words, dirs } = SIZES[size];
  const grid = new Array(n * n).fill(null);
  const chosen = [];
  for (const cand of shuffled(candidates, rng)) {
    if (chosen.length >= words) break;
    if (chosen.some((c) => hides(cand, c) || hides(c, cand))) continue;
    const spots = [];
    for (let i = 0; i < n * n; i += 1) {
      for (const [dx, dy] of dirs) {
        const len = cand.cells.length - 1;
        const x = i % n;
        const y = Math.floor(i / n);
        const ex = x + dx * len;
        const ey = y + dy * len;
        if (ex < 0 || ey < 0 || ex >= n || ey >= n) continue;
        let ok = true;
        let shared = 0;
        for (let k = 0; k <= len && ok; k += 1) {
          const at = grid[(y + dy * k) * n + x + dx * k];
          if (at === cand.cells[k]) shared += 1;
          else if (at !== null) ok = false;
        }
        if (ok && shared <= len) spots.push({ from: i, to: ey * n + ex });
      }
    }
    if (!spots.length) continue;
    const spot = spots[Math.floor(rng() * spots.length)];
    line(spot.from, spot.to, n).forEach((c, k) => { grid[c] = cand.cells[k]; });
    chosen.push({ cells: cand.cells, ...spot });
  }
  if (chosen.length < words) return null;
  const fill = candidates.flatMap((w) => w.cells);
  for (let i = 0; i < grid.length; i += 1) if (grid[i] === null) grid[i] = fill[Math.floor(rng() * fill.length)];
  // The filler must not spell a listed word a second time.
  if (chosen.some((w) => findAll(grid, n, w.cells).length !== 1)) return null;
  return { grid, words: chosen.map((w) => ({ text: w.cells.join(''), from: w.from, to: w.to })) };
}

export function build(lang, theme, size, rng) {
  const candidates = pool(lang, theme, SIZES[size].n);
  for (let k = 0; k < 200; k += 1) {
    const out = tryBuild(size, candidates, rng);
    if (out) return out;
  }
  throw new Error('wordsearch: could not build a grid');
}
