// Client helpers for friends: the open-panel event, the recent players list (kept on this device),
// the incoming request count, and linking this device's push subscription to the friends server.
import { useEffect, useState } from 'react';
import { registerPushNotifications } from '../services/analytics';
import { t } from '../i18n/index.js';

export const OPEN_FRIENDS_EVENT = 'bingo:open-friends';
export const FRIENDS_CHANGED_EVENT = 'bingo:friends-changed';
const COUNT_EVENT = 'bingo:friends-count';
const RECENT_KEY = 'bingo_recent_players_v1';
const RECENT_MAX = 20;

export function openFriends(tab) {
  try { window.dispatchEvent(new CustomEvent(OPEN_FRIENDS_EVENT, { detail: { tab } })); } catch {}
}

// Bot seats are never friends: ids starting with 'bot' or flagged by the room.
export function isBotPlayer(p, roomData) {
  if (!p) return true;
  if (roomData?.isBot) return true;
  return Boolean(p.isBot) || String(p.id || '').startsWith('bot');
}

// ---- Recent players ---------------------------------------------------------------------------
export function getRecentPlayers() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.filter(e => e && e.roomId && e.playerId && e.name) : [];
  } catch {
    return [];
  }
}

// Remember the other people in a server multiplayer room, newest first, one entry per name.
export function recordRecentPlayers(roomData, myPlayerId) {
  if (!roomData || roomData.isBot || !roomData.id || !Array.isArray(roomData.players)) return;
  const others = roomData.players.filter(p => p && p.id !== myPlayerId && p.name && !isBotPlayer(p, roomData));
  if (others.length === 0) return;
  const list = getRecentPlayers();
  let changed = false;
  for (const p of others) {
    const name = String(p.name).slice(0, 24);
    const idx = list.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
    const existing = idx >= 0 ? list[idx] : null;
    if (existing && existing.roomId === roomData.id && existing.playerId === p.id) continue;
    if (idx >= 0) list.splice(idx, 1);
    list.unshift({ roomId: roomData.id, playerId: p.id, name, at: Date.now() });
    changed = true;
  }
  if (!changed) return;
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch {}
}

// ---- Incoming request count (menu badge) ------------------------------------------------------
let incomingCount = 0;
export function setIncomingCount(n) {
  const next = Math.max(0, Number(n) || 0);
  if (next === incomingCount) return;
  incomingCount = next;
  try { window.dispatchEvent(new Event(COUNT_EVENT)); } catch {}
}

export function useIncomingCount() {
  const [n, setN] = useState(incomingCount);
  useEffect(() => {
    const sync = () => setN(incomingCount);
    window.addEventListener(COUNT_EVENT, sync);
    sync();
    return () => window.removeEventListener(COUNT_EVENT, sync);
  }, []);
  return n;
}

// ---- Push ---------------------------------------------------------------------------------------
export function notificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))]);
}

function sendSubscription(socket, sub) {
  if (!socket || !sub) return;
  const json = typeof sub.toJSON === 'function' ? sub.toJSON() : sub;
  socket.emit('push:device', { subscription: json }, () => {});
}

// Link an existing subscription to this device (no prompt). Called after every hello.
export async function syncDevicePush(socket) {
  if (notificationPermission() !== 'granted') return false;
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 4000);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) { sendSubscription(socket, sub); return true; }
  } catch {}
  return false;
}

// Ask for permission when needed (call from a tap), subscribe, and link it to this device.
// Resolves { ok, reason } where reason is 'unsupported' | 'denied' | 'failed'.
export async function enableDevicePush(socket) {
  const perm = notificationPermission();
  if (perm === 'unsupported') return { ok: false, reason: 'unsupported' };
  if (perm === 'denied') return { ok: false, reason: 'denied' };
  const res = await registerPushNotifications();
  if (!res || !res.granted) {
    return { ok: false, reason: notificationPermission() === 'denied' ? 'denied' : 'failed' };
  }
  sendSubscription(socket, res.subscription);
  return { ok: true };
}

// Short "last seen" text: "Last seen just now", "Last seen 5 min ago", "Last seen 2 h ago", "Last seen 3 d ago".
export function lastSeenText(ts) {
  if (!ts) return t('friends.status.offline');
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return t('friends.seen.now');
  if (mins < 60) return t('friends.seen.min', { n: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t('friends.seen.h', { n: hours });
  return t('friends.seen.d', { n: Math.floor(hours / 24) });
}

export function statusText(f) {
  if (f.status === 'in-game') return t('friends.status.inGame');
  if (f.status === 'in-room') return t('friends.status.inRoom');
  if (f.status === 'online') return t('friends.status.online');
  return lastSeenText(f.lastSeen);
}
