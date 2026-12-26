// Players this device blocked, per room (server/trust.js keeps the real list by device). The
// server already stops their new chat and reactions; this hides lines that arrived before the block
// and lets the player sheet show Unblock.
import { useEffect, useSyncExternalStore } from 'react';
import { socketCall } from './socketCall';
import { getDeviceId } from '../utils/identity';

const EVENT = 'khelo:blocks-change';
const rooms = new Map(); // `${kind}:${room}` -> Set(playerId)
const EMPTY = new Set();
const fetched = new Set();

const keyOf = (kind, room) => `${kind === 'game' ? 'game' : 'bingo'}:${String(room || '').toUpperCase()}`;

function emit() {
  try { window.dispatchEvent(new Event(EVENT)); } catch {}
}

export function blockedIn(kind, room) {
  return rooms.get(keyOf(kind, room)) || EMPTY;
}

export function markBlocked(kind, room, playerId, on) {
  const k = keyOf(kind, room);
  const next = new Set(rooms.get(k) || []);
  if (on) next.add(playerId); else next.delete(playerId);
  rooms.set(k, next);
  if (rooms.size > 50) rooms.delete(rooms.keys().next().value);
  emit();
}

function subscribe(fn) {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}

// The set of blocked seat ids in this room; asks the server once per room (only when the room or
// its seats change, so it costs one small call per join).
export function useBlockedIn(socket, kind, room, seatsKey = '') {
  const k = keyOf(kind, room);
  const set = useSyncExternalStore(subscribe, () => rooms.get(k) || EMPTY, () => EMPTY);
  useEffect(() => {
    if (!socket || !room) return;
    const fk = `${k}|${seatsKey}`;
    if (fetched.has(fk)) return;
    fetched.add(fk);
    if (fetched.size > 200) fetched.delete(fetched.values().next().value);
    socketCall(socket, 'trust:blockedHere', { kind, room, deviceId: getDeviceId() }).then((res) => {
      if (!res?.success || !Array.isArray(res.ids)) { fetched.delete(fk); return; }
      if (res.ids.length === 0 && !(rooms.get(k) || EMPTY).size) return;
      rooms.set(k, new Set(res.ids));
      emit();
    });
  }, [socket, k, kind, room, seatsKey]);
  return set;
}
