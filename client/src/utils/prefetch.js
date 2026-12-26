// The screens and sheets that load on demand (React.lazy) are fetched once the app has settled, so
// they open instantly later and work offline (the service worker caches each file it serves).
// The admin dashboard is never prefetched: players do not need it.
export const loadWatchPage = () => import('../pages/WatchPage');
export const loadLegalPage = () => import('../pages/LegalPage');
export const loadAdminDashboard = () => import('../pages/AdminDashboard');
// Khelo game page and room shell; each game's own board and rules load per game (play/catalog.js).
export const loadGamePlay = () => import('../pages/GamePlay');
export const loadGameRoom = () => import('../pages/GameRoom');

let started = false;
export function prefetchLazyScreens() {
  if (started || typeof window === 'undefined') return;
  started = true;
  // Respect Save-Data: then they load when first opened.
  try { if (navigator.connection && navigator.connection.saveData) return; } catch {}
  const run = () => {
    const jobs = [
      () => import('../components/ReplaySheet'),
      () => import('../components/FriendsPanel'),
      () => import('../components/ProfileSheet'),
      loadGamePlay,
      loadGameRoom,
      loadWatchPage,
      loadLegalPage
    ];
    // One at a time, in idle moments, so they never compete with the game.
    const next = () => {
      const job = jobs.shift();
      if (!job) return;
      job().catch(() => {}).finally(() => idle(next));
    };
    next();
  };
  const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 400));
  if (document.readyState === 'complete') setTimeout(() => idle(run), 1500);
  else window.addEventListener('load', () => setTimeout(() => idle(run), 1500), { once: true });
}
