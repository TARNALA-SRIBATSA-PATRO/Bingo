// Favourite games, in the order the player keeps them. Stored on this device only: there are no
// accounts, and the device id lives in the same localStorage, so a server copy could never be
// found again once this storage is gone.
import { useSyncExternalStore } from 'react';

export const FAV_KEY = 'khelo_favs_v1';
export const FAV_MAX = 200;
const EVENT = 'khelo:favs-change';
const ID_RE = /^[a-z0-9]{2,20}$/;
const NONE = [];

let cacheRaw = null;
let cache = NONE;
let memory = null; // used when storage is blocked or full

export function cleanIds(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter(id => typeof id === 'string' && ID_RE.test(id)))].slice(0, FAV_MAX);
}

// The same array until the stored value changes, as useSyncExternalStore needs.
export function getFavorites() {
  let raw = null;
  try { raw = localStorage.getItem(FAV_KEY); } catch {}
  if (memory !== null) raw = memory;
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    const v = JSON.parse(raw || 'null');
    cache = v && v.v === 1 ? cleanIds(v.ids) : NONE;
  } catch {
    cache = NONE;
  }
  return cache;
}

function write(ids) {
  const raw = JSON.stringify({ v: 1, ids: cleanIds(ids) });
  try { localStorage.setItem(FAV_KEY, raw); memory = null; } catch { memory = raw; }
  try { window.dispatchEvent(new Event(EVENT)); } catch {}
}

// A new favourite goes to the end, so the chosen order of the others stays.
export function toggleFavorite(id) {
  if (!ID_RE.test(String(id))) return false;
  const ids = getFavorites();
  const had = ids.includes(id);
  write(had ? ids.filter(x => x !== id) : [...ids, id]);
  return !had;
}

// Moves a favourite one place up (-1) or down (+1) among the ones on screen: `visible` skips
// saved games this build does not show.
export function moveFavorite(id, step, visible) {
  const ids = [...getFavorites()];
  const shown = visible ? ids.filter(x => visible.includes(x)) : ids;
  const other = shown[shown.indexOf(id) + step];
  if (!shown.includes(id) || other === undefined) return false;
  const a = ids.indexOf(id);
  const b = ids.indexOf(other);
  [ids[a], ids[b]] = [ids[b], ids[a]];
  write(ids);
  return true;
}

function subscribe(fn) {
  window.addEventListener(EVENT, fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener('storage', fn);
  };
}

export function useFavorites() {
  return useSyncExternalStore(subscribe, getFavorites, () => NONE);
}
