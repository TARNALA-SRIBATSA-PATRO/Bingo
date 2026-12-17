// The guided practice game: whether it has been done or skipped (kept on the device), and a small
// in-memory switch that starts it. The layer that runs it is components/TutorialLayer.jsx; the
// steps are utils/tutorialSteps.js and the words utils/tutorialCopy.js.
import { useSyncExternalStore } from 'react';
import { getRounds } from './stats';

const DONE_KEY = 'bingo_tutorial_v1';
const START_EVENT = 'bingo:tutorial-start';

// 'done' | 'skipped' | null
export function tutorialStatus() {
  try { return localStorage.getItem(DONE_KEY); } catch { return null; }
}

export function markTutorial(status = 'done') {
  try { localStorage.setItem(DONE_KEY, status === 'skipped' ? 'skipped' : 'done'); } catch {}
}

// Offered once, to a player who has not finished a round on this device yet.
export function shouldOfferTutorial() {
  if (tutorialStatus()) return false;
  try { return getRounds().length === 0; } catch { return false; }
}

// Ask the layer to start a practice game (app menu, How to play, the first-play offer).
export function requestTutorial() {
  try { window.dispatchEvent(new Event(START_EVENT)); } catch {}
}
export const TUTORIAL_START_EVENT = START_EVENT;

// Whether a guided game is running, for screens that want to step aside (html.is-tutorial).
let running = false;
const listeners = new Set();
export function setTutorialRunning(on) {
  if (running === Boolean(on)) return;
  running = Boolean(on);
  try { document.documentElement.classList.toggle('is-tutorial', running); } catch {}
  listeners.forEach(fn => fn());
}
export function useTutorialRunning() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => running,
    () => false
  );
}
