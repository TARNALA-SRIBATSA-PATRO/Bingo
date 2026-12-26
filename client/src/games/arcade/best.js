// Personal best scores for the arcade games, kept on this device only.
// { [key]: { random: n, daily: { day, n } } } in localStorage; key = game id plus its variant
// (walls, level...) so different setups are not compared.
const KEY = 'khelo_arcade_best_v1';

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function readBest(key, seedMode, day) {
  const g = load()[key] || {};
  if (seedMode === 'daily') return g.daily && g.daily.day === day ? Number(g.daily.n) || 0 : 0;
  return Number(g.random) || 0;
}

// Records a finished game; returns { best, newBest }.
export function saveBest(key, seedMode, day, n) {
  const all = load();
  const g = all[key] && typeof all[key] === 'object' ? all[key] : {};
  const prev = readBest(key, seedMode, day);
  const newBest = n > prev && n > 0;
  if (newBest) {
    if (seedMode === 'daily') g.daily = { day, n };
    else g.random = n;
    all[key] = g;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
  }
  return { best: Math.max(prev, n), newBest };
}
