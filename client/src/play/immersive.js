// Immersive (full screen) play for action games: which games use it, and the pure state behind it.
// A game asks for it with meta.shell.immersive: true. The ids below get it by default so a game
// added later needs nothing extra; shell.immersive: false opts one out. No React here (tests).
export const IMMERSIVE_IDS = new Set([
  'galirunner', 'pahadidash', 'bubbles', 'match3', 'snake', 'pinball', 'bricks', 'cricket',
  'basketball', 'penalty', 'bowling', 'darts', 'badminton', 'tabletennis', 'pool', 'minigolf',
  'airhockey', 'gillidanda', 'lagori', 'archery',
]);

// Window events a board may listen to, to stop and continue its own loop.
export const PAUSE_EVENT = 'khelo:pause';
export const RESUME_EVENT = 'khelo:resume';

export function isImmersive(id, shell) {
  if (shell?.immersive === true) return true;
  return shell?.immersive !== false && IMMERSIVE_IDS.has(id);
}

// 'landscape' only when the game's meta says so.
export function orientationFor(meta) {
  return meta?.orientation === 'landscape' || meta?.shell?.orientation === 'landscape' ? 'landscape' : 'portrait';
}

export const initialState = { fs: false, sheet: false, optedOut: false };

export function reduce(state, event) {
  switch (event.type) {
    case 'fs-enter': return { ...state, fs: true, optedOut: false };
    // Leaving full screen that the app did not ask for (Esc, Back, swipe) pauses a running game.
    case 'fs-exit': return { ...state, fs: false, sheet: state.sheet || Boolean(!event.byApp && event.playing) };
    case 'pause': return event.playing ? { ...state, sheet: true } : state;
    case 'resume': return { ...state, sheet: false };
    case 'opt-out': return { ...state, optedOut: true };
    case 'game-over': return { ...state, sheet: false };
    default: return state;
  }
}

export function shouldKeepAwake({ playing, paused, hidden, runOver }) {
  return Boolean(playing && !paused && !hidden && !runOver);
}

export function fullscreenElement(doc = globalThis.document) {
  return doc?.fullscreenElement || doc?.webkitFullscreenElement || null;
}

export function fullscreenSupported(doc = globalThis.document) {
  const el = doc?.documentElement;
  return Boolean(el && (el.requestFullscreen || el.webkitRequestFullscreen));
}

let appExit = false;
// True once for an exit the app asked for.
export function takeAppExit() {
  const v = appExit;
  appExit = false;
  return v;
}

// Must run inside a user gesture. Never throws.
export function enterFullscreen(doc = globalThis.document) {
  const el = doc?.documentElement;
  if (!el || fullscreenElement(doc)) return;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.();
    p?.catch?.(() => {});
  } catch {}
}

export function exitFullscreen(doc = globalThis.document) {
  if (!fullscreenElement(doc)) return;
  appExit = true;
  try {
    const p = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.();
    p?.catch?.(() => { appExit = false; });
  } catch { appExit = false; }
}

export function lockOrientation(orientation) {
  try { globalThis.screen?.orientation?.lock?.(orientation)?.catch?.(() => {}); } catch {}
}

export function unlockOrientation() {
  try { globalThis.screen?.orientation?.unlock?.(); } catch {}
}

export const STRINGS = {
  en: {
    pause: 'Pause', paused: 'Paused', resume: 'Resume', soundOn: 'Sound on', soundOff: 'Sound off',
    exitFs: 'Exit full screen', enterFs: 'Full screen', leave: 'Leave game', home: 'Home',
    tap: 'Tap for full screen', addHome: 'Add this app to your home screen to play in full screen',
  },
  hi: {
    pause: 'रोकें', paused: 'खेल रुका है', resume: 'जारी रखें', soundOn: 'आवाज़ चालू', soundOff: 'आवाज़ बंद',
    exitFs: 'फ़ुल स्क्रीन से बाहर आएँ', enterFs: 'फ़ुल स्क्रीन', leave: 'खेल छोड़ें', home: 'होम',
    tap: 'फ़ुल स्क्रीन के लिए टैप करें', addHome: 'फ़ुल स्क्रीन में खेलने के लिए इस ऐप को होम स्क्रीन पर जोड़ें',
  },
};
