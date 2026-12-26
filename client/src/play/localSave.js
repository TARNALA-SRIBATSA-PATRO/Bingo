// The offline bot game in progress, kept in this tab's sessionStorage so a reload (or the phone
// discarding the tab to free memory) continues the game instead of starting a new one. One game
// per tab; it is dropped when the game ends or the player leaves the room screen.
const KEY = 'khelo_local_game_v1';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function loadLocalGame(gameId, search) {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!v || v.gameId !== gameId || v.search !== String(search || '') || !v.snap || Date.now() - (v.at || 0) > MAX_AGE_MS) return null;
    if (!Array.isArray(v.players) || typeof v.instance !== 'string') return null;
    return v;
  } catch {
    return null;
  }
}

export function saveLocalGame(entry) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...entry, at: Date.now() })); } catch {}
}

export function dropLocalGame() {
  try { sessionStorage.removeItem(KEY); } catch {}
}
