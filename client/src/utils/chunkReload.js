// After a deploy, a page still running the old build can ask for a code file (a lazy screen, a
// game's board) that no longer exists on the server. That cannot be retried in place (Vite
// troubleshooting guide), so the page reloads once to pick up the new build. Seats and offline
// games survive a reload. A guard stops a reload loop when the file is missing for another reason.
const KEY = 'khelo_chunk_reload_at';
const GAP_MS = 60 * 1000;

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Failed to fetch dynamically|ChunkLoadError|Loading chunk \S+ failed/i;

export function isChunkLoadError(err) {
  const msg = typeof err === 'string' ? err : (err && (err.message || err.reason?.message)) || '';
  return CHUNK_ERROR.test(String(msg)) || err?.name === 'ChunkLoadError';
}

// Reloads at most once a minute; returns true when it reloads.
export function reloadForNewBuild() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false; // offline: the files are just unreachable
  try {
    const last = Number(sessionStorage.getItem(KEY)) || 0;
    if (Date.now() - last < GAP_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false; // no storage: no guard, so no automatic reload
  }
  window.location.reload();
  return true;
}

export function installChunkReload() {
  if (typeof window === 'undefined') return;
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadForNewBuild()) event.preventDefault();
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) reloadForNewBuild();
  });
}
