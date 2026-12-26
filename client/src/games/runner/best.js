// Personal best distances for the runner games, kept on this device only.
// { [gameId]: { random: m, daily: { day, m } } } in localStorage.
const KEY = 'khelo_runner_best_v1';

function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function readBest(id, track, day) {
  const g = load()[id] || {};
  if (track === 'daily') return g.daily && g.daily.day === day ? Number(g.daily.m) || 0 : 0;
  return Number(g.random) || 0;
}

// Records a finished run; returns { best, newBest }.
export function saveBest(id, track, day, m) {
  const all = load();
  const g = all[id] && typeof all[id] === 'object' ? all[id] : {};
  const prev = readBest(id, track, day);
  const newBest = m > prev && m > 0;
  if (newBest) {
    if (track === 'daily') g.daily = { day, m };
    else g.random = m;
    all[id] = g;
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
  }
  return { best: Math.max(prev, m), newBest: newBest && prev > 0 ? true : newBest };
}
