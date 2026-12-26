// A card game's hand-by-hand table, shared with the end-of-game sheet (pages/GameRoom.jsx), which
// would otherwise cover the copy drawn on the table. games/cards/RoundLog.jsx publishes it while
// it is on screen; the sheet shows it, folded, under the scores.
import { useSyncExternalStore } from 'react';

let current = null;
const subs = new Set();

export function setResultLog(log) {
  current = log;
  subs.forEach((fn) => fn());
}

const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const read = () => current;

export function useResultLog() {
  return useSyncExternalStore(subscribe, read, read);
}
