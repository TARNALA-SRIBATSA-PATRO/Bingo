import { useEffect, useSyncExternalStore } from 'react';
import { haptic } from './haptics';

// One queue for progress notices: achievement and streak unlocks, rewards, festival event progress.
// They show one at a time through the app's short notice, except while the round result popup is
// open: then they are listed inside the popup (useProgressHold) instead of a toast on top of it,
// and a notice shown there is not toasted again when the popup closes.

const TOAST_MS = 3200;
const GAP_MS = 200;
const MAX_QUEUE = 6;

const state = {
  notify: null,     // showNotif from GameContext (set by ProgressLayer)
  queue: [],        // waiting to toast: { text, type, ms, at }
  held: [],         // shown inside the result popup: { id, text, type }
  holds: 0,
  timer: null,
  busyUntil: 0,
  seq: 0,
  listeners: new Set()
};
let heldSnapshot = state.held;

function emit() {
  heldSnapshot = state.held.slice();
  for (const fn of state.listeners) fn();
}

function moveToHeld(item) {
  if (state.held.length >= MAX_QUEUE || state.held.some(h => h.text === item.text)) return;
  state.held.push({ id: ++state.seq, text: item.text, type: item.type });
  if (item.buzz) haptic('achievement');
}

function schedule() {
  clearTimeout(state.timer);
  state.timer = null;
  if (!state.queue.length || state.holds > 0) return;
  const now = Date.now();
  const wait = Math.max(state.queue[0].at - now, state.busyUntil - now, 0);
  state.timer = setTimeout(pump, wait);
}

function pump() {
  state.timer = null;
  if (state.holds > 0) return;
  const next = state.queue.shift();
  if (!next) return;
  state.notify?.(next.text, next.type, next.ms);
  if (next.buzz) haptic('achievement');
  state.busyUntil = Date.now() + next.ms + GAP_MS;
  schedule();
}

export function setProgressNotifier(fn) {
  state.notify = fn;
}

// delay: how long after now the notice may show (after the round's own result sounds and notices).
export function queueProgressNotice(text, { type = 'success', ms = TOAST_MS, delay = 1200, buzz = true } = {}) {
  if (!text) return;
  const item = { text, type, ms, at: Date.now() + delay, buzz };
  if (state.holds > 0) { moveToHeld(item); emit(); return; }
  if (state.queue.length >= MAX_QUEUE || state.queue.some(q => q.text === text)) return;
  state.queue.push(item);
  schedule();
}

export function resetProgressNotices() {
  clearTimeout(state.timer);
  state.timer = null;
  state.queue = [];
}

function hold() {
  state.holds += 1;
  clearTimeout(state.timer);
  state.timer = null;
  if (state.queue.length) {
    for (const item of state.queue) moveToHeld(item);
    state.queue = [];
  }
  emit();
}

function release() {
  state.holds = Math.max(0, state.holds - 1);
  if (state.holds === 0) {
    state.held = [];
    emit();
    // Anything that arrives from here on toasts as usual, starting a moment after the popup closes.
    state.busyUntil = Math.max(state.busyUntil, Date.now() + 400);
    schedule();
  }
}

function subscribe(fn) {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}
const getHeld = () => heldSnapshot;

// While `active` (the result popup is open), progress notices collect here instead of toasting.
export function useProgressHold(active) {
  useEffect(() => {
    if (!active) return undefined;
    hold();
    return release;
  }, [active]);
  return useSyncExternalStore(subscribe, getHeld, getHeld);
}
