// Short vibrations for game moments, behind the "Vibration" setting. Silent where the device or
// browser has no vibration (desktop, iOS Safari).
import { getSetting } from './settings';

export const PATTERNS = {
  turn: 40, // your turn
  mark: 15, // a called number was on your card
  line: [30, 60, 30], // you completed a line
  win: [120, 80, 220], // bingo
  reaction: 10, // someone sent a reaction
  achievement: [20, 50, 20, 50, 60] // an achievement or reward unlocked
};

export function canVibrate() {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function haptic(kind) {
  if (!canVibrate()) return;
  if (getSetting('vibration') === false) return;
  // Pages in the background cannot vibrate anyway; Chrome logs a warning when they try.
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const pattern = PATTERNS[kind];
  if (!pattern) return;
  try { navigator.vibrate(pattern); } catch {}
}

// The seat id of this device in the current room, to skip vibrating for your own reactions.
function mySeatId() {
  try {
    const s = JSON.parse(localStorage.getItem('bingo_session') || 'null');
    return s?.playerId || null;
  } catch {
    return null;
  }
}

export function hapticReaction(fromId) {
  if (fromId && fromId === mySeatId()) return;
  haptic('reaction');
}
