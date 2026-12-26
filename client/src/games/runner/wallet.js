// The runner games' shared wallet on this device (coins, upgrades, tasks, looks, potlis).
// Storage is untrusted: everything read is passed through sanitize(). Never throws.
import { sanitize, defaultState } from '../../../../games/runner/economy.js';

export const KEY = 'khelo_runner_wallet_v1';
const EVT = 'khelo-runner-wallet';
let mem = null; // fallback when localStorage is unavailable (private mode)

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch { /* unreadable or blocked */ }
  return mem ? sanitize(mem) : defaultState();
}

export function save(state) {
  const s = sanitize(state);
  mem = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode or full */ }
  try { window.dispatchEvent(new CustomEvent(EVT)); } catch { /* no window */ }
  return s;
}

// fn(state) returns a new state, or an object with a `state` field (economy results), or nothing
// to keep it. Returns { state, result } where result is what fn returned.
export function update(fn) {
  const cur = load();
  let result;
  try { result = fn(cur); } catch { return { state: cur, result: undefined }; }
  const next = result && typeof result === 'object' && 'state' in result ? result.state : result;
  if (!next || typeof next !== 'object') return { state: cur, result };
  return { state: save(next), result };
}

// Calls cb() when the wallet changes (this tab or another). Returns an unsubscribe function.
export function subscribe(cb) {
  const on = () => { try { cb(); } catch { /* ignore */ } };
  const onStorage = (e) => { if (!e || e.key === KEY || e.key === null) on(); };
  try {
    window.addEventListener(EVT, on);
    window.addEventListener('storage', onStorage);
  } catch { return () => {}; }
  return () => {
    try {
      window.removeEventListener(EVT, on);
      window.removeEventListener('storage', onStorage);
    } catch { /* ignore */ }
  };
}
