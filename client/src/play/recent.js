// Recently played games for the hub's "Continue playing" row: games started on this device,
// merged with the finished results play/gameStats.js already keeps.
export const RECENT_KEY = 'khelo_recent_v1';
export const RECENT_SHOWN = 6;
const STATS_KEY = 'khelo_stats_v1';
const KEEP = 24;
const ID_RE = /^[a-z0-9]{2,20}$/;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}

const valid = (e) => e && typeof e.g === 'string' && ID_RE.test(e.g) && Number.isFinite(e.at);

function started() {
  const v = read(RECENT_KEY);
  return v && v.v === 1 && Array.isArray(v.list) ? v.list.filter(valid) : [];
}

export function markPlayed(id, at = Date.now()) {
  if (!ID_RE.test(String(id))) return;
  const list = [{ g: id, at }, ...started().filter(e => e.g !== id)].slice(0, KEEP);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify({ v: 1, list })); } catch {}
}

// Game ids, newest first. `available` drops games this build does not show.
export function getRecent(available, limit = RECENT_SHOWN) {
  const log = read(STATS_KEY)?.log;
  const all = [...started(), ...(Array.isArray(log) ? log.filter(valid) : [])].sort((a, b) => b.at - a.at);
  const ids = [...new Set(all.map(e => e.g))];
  return (available ? ids.filter(id => available.includes(id)) : ids).slice(0, limit);
}
