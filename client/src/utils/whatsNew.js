// "What's new" after a big release. The 3.0 release renamed Bingo to Khel Mandi, so a player who
// used the old app (even months ago) is told once, on the next open; a brand-new player is not.
//
// Who is a returning player: someone whose browser already held the old app's data when this
// module first ran (it is imported first in main.jsx, before anything can write a key). The old app
// kept its data under bingo_* keys (name, device id, stats, settings...) and _b_* (analytics id),
// plus a name cookie. lastSeenVersion records the newest release whose notice the player has seen.
const LAST_SEEN_KEY = 'khelo_last_seen_version';
export const WHATS_NEW_VERSION = '3.0.0';
export const WHATS_NEW_EVENT = 'khelo:whatsnew';

// Compares 'a.b.c' versions; a missing or odd part counts as 0.
export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) < (pb[i] || 0) ? -1 : 1;
  }
  return 0;
}

// True when the storage holds anything the old Bingo app wrote.
export function hasOldAppData(keys = [], cookie = '') {
  if (keys.some(k => typeof k === 'string' && (k.startsWith('bingo_') || k.startsWith('_b_')))) return true;
  return /(?:^|;\s*)bingo_persistent_player_name=[^;]+/.test(String(cookie || ''));
}

// Decides at start-up: 'show' (returning player who has not seen this release's notice),
// 'new' (first visit: nothing to show) or 'seen'.
export function decide(lastSeen, oldData, version = WHATS_NEW_VERSION) {
  if (lastSeen) return compareVersions(lastSeen, version) < 0 ? 'show' : 'seen';
  return oldData ? 'show' : 'new';
}

let state = 'seen';
(function snapshot() {
  try {
    if (typeof localStorage === 'undefined') return;
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    const lastSeen = localStorage.getItem(LAST_SEEN_KEY);
    const cookie = typeof document !== 'undefined' ? document.cookie : '';
    state = decide(lastSeen, hasOldAppData(keys, cookie));
    // A first visit starts on the current release, so later visits do not look like an old player.
    if (state === 'new') localStorage.setItem(LAST_SEEN_KEY, WHATS_NEW_VERSION);
  } catch {}
})();

export function shouldShowWhatsNew() {
  return state === 'show';
}

export function markWhatsNewSeen() {
  state = 'seen';
  try { localStorage.setItem(LAST_SEEN_KEY, WHATS_NEW_VERSION); } catch {}
}

// Opens the sheet again from the menu.
export function openWhatsNew() {
  try { window.dispatchEvent(new Event(WHATS_NEW_EVENT)); } catch {}
}
