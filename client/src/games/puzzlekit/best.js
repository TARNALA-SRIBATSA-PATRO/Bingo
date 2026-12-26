// Best time, fewest moves and best score per puzzle variant, kept on this device only.
const KEY = 'khelo_puzzle_best_v1';

export function loadAll() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export const readBest = (key) => loadAll()[key] || {};

// Returns { time, score } flags for what was beaten.
export function saveBest(key, { time, moves, score }) {
  const all = loadAll();
  const cur = { ...all[key] };
  const out = { time: false, score: false };
  if (time > 0 && (!cur.time || time < cur.time)) { cur.time = time; out.time = true; }
  if (moves > 0 && (!cur.moves || moves < cur.moves)) cur.moves = moves;
  if (score > 0 && (!cur.score || score > cur.score)) { cur.score = score; out.score = true; }
  all[key] = cur;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
  return out;
}
