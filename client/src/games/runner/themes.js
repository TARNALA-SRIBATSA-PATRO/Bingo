// Which world a run is painted in. Festival tours follow the calendar (IST); otherwise the theme
// comes from the run's seed, so every run looks a little different. Solo players can pick one.
const IST_MS = 5.5 * 3600 * 1000;

// Festival windows (month 1-12, first day, last day) per year; Pongal and the monsoon are fixed.
const MOVING = {
  holi: { 2026: [3, 1, 5], 2027: [3, 19, 24], 2028: [3, 8, 13], 2029: [2, 26, 3, 3] },
  diwali: { 2026: [11, 4, 12], 2027: [10, 25, 11, 2], 2028: [10, 13, 21], 2029: [11, 1, 9] },
};

function istDate(now) {
  const d = new Date(now + IST_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}
const key = (m, d) => m * 100 + d;
function within(t, w) {
  if (!w) return false;
  const k = key(t.m, t.d);
  if (w.length === 4) return k >= key(w[0], w[1]) && k <= key(w[2], w[3]);
  return k >= key(w[0], w[1]) && k <= key(w[0], w[2]);
}

// 'diwali' | 'holi' | 'pongal' | 'monsoon' | null
export function festivalFor(now = Date.now()) {
  const t = istDate(Number.isFinite(now) ? now : Date.now());
  if (within(t, MOVING.diwali[t.y])) return 'diwali';
  if (within(t, MOVING.holi[t.y])) return 'holi';
  if (t.m === 1 && t.d >= 13 && t.d <= 17) return 'pongal';
  if ((t.m >= 7 && t.m <= 8) || (t.m === 9 && t.d <= 15)) return 'monsoon';
  return null;
}

const BASE = { galirunner: ['morning', 'evening', 'festival'], pahadidash: ['day', 'dusk', 'snow'] };

export function themeFor(art, seed, now, override) {
  const all = art.themes || [];
  if (override && all.includes(override)) return override;
  const fest = festivalFor(now);
  if (fest && all.includes(fest)) return fest;
  const base = BASE[art.id] || all.slice(0, 3);
  return base[((seed >>> 0) % 997) % base.length];
}

const OVERRIDE_KEY = 'khelo_runner_theme_v1';
export function readOverride(game) {
  try { const v = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}'); return typeof v[game] === 'string' ? v[game] : ''; } catch { return ''; }
}
export function saveOverride(game, theme) {
  try {
    const v = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}');
    if (theme) v[game] = String(theme).slice(0, 16); else delete v[game];
    localStorage.setItem(OVERRIDE_KEY, JSON.stringify(v));
  } catch { /* storage full or blocked */ }
}
