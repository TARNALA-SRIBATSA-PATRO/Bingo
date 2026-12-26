// What the server needs to know about this device's push subscription besides the subscription
// itself: the app language (every push is written in it) and whether this device has played a game
// other than Bingo (the new games intro pushes stop then, server/softLaunch.js).
// POST /api/push/update { endpoint, lang?, playedOther? }; nothing is sent without a subscription.
import { getSetting } from './settings';

const PLAYED_KEY = 'khelo_played_other_v1'; // '1' once reported to the server
const SENT_LANG_KEY = 'khelo_push_lang_v1'; // the language last sent for this subscription

function read(key) {
  try { return localStorage.getItem(key) || ''; } catch { return ''; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}

export function currentLang() {
  return getSetting('lang') === 'hi' ? 'hi' : 'en';
}

export function hasPlayedOther() {
  return read(PLAYED_KEY) === '1' || read(PLAYED_KEY) === 'pending';
}

async function currentEndpoint() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  if (!('Notification' in window) || Notification.permission !== 'granted') return null;
  try {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub ? sub.endpoint : null;
  } catch {
    return null;
  }
}

async function post(body) {
  const endpoint = await currentEndpoint();
  if (!endpoint) return false;
  try {
    const res = await fetch('/api/push/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint, ...body })
    });
    return res.ok;
  } catch {
    return false;
  }
}

// The language changed (or was never sent for this subscription): tell the server once.
export async function syncPushLang(force = false) {
  const lang = currentLang();
  if (!force && read(SENT_LANG_KEY) === lang) return false;
  const ok = await post({ lang });
  if (ok) write(SENT_LANG_KEY, lang);
  return ok;
}

// A game other than Bingo was played on this device. Reported once; kept pending until a
// subscription exists so a later subscribe carries it.
export async function reportPlayedOther() {
  if (read(PLAYED_KEY) === '1') return false;
  write(PLAYED_KEY, 'pending');
  const ok = await post({ playedOther: true });
  if (ok) write(PLAYED_KEY, '1');
  return ok;
}

// For /api/push/subscribe: the fields to send with a new subscription.
export function subscribeExtras() {
  return { lang: currentLang(), ...(hasPlayedOther() ? { playedOther: true } : {}) };
}

// After a subscribe went through with subscribeExtras().
export function markSubscribed() {
  write(SENT_LANG_KEY, currentLang());
  if (read(PLAYED_KEY) === 'pending') write(PLAYED_KEY, '1');
}
