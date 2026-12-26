// What a recovery code carries between devices (server/trust.js). Progress lives in this
// browser's storage; a copy of these keys is kept with the code on the server and written back on
// the new device. The device ids themselves never move: the server moves what it keeps for the old
// id to the new one, and the old device starts over as a new player.
//
// Google sign-in was considered and left out on purpose (no accounts, no personal data). If it is
// added later, link it to the same server identity as the recovery code instead of a second store.
import { setPersistentPlayerName, getPersistentPlayerNameSync, clearPersistentPlayerName } from '../utils/storageUtils';

export const SYNC_KEYS = [
  'khelo_stats_v1', 'khelo_favs_v1', 'khelo_recent_v1', 'khelo_bot_results_v1', 'khelo_played_other_v1',
  'khelo_runner_wallet_v1', 'khelo_runner_best_v1', 'khelo_runner_theme_v1', 'khelo_arcade_best_v1',
  'khelo_puzzle_best_v1', 'khelo_solitaire_best_v1', 'khelo_brainvita_v1',
  'bingo_stats_v1', 'bingo_streak_v1', 'bingo_rewards_v1', 'bingo_achievements_v1', 'bingo_event_rewards_v1',
  // The analytics id (support, push subscriptions) moves with the identity too.
  '_b_device_id'
];
const NAME_KEY = 'bingo_persistent_player_name';
// Device-only keys the old device drops when its identity moves away.
const IDENTITY_KEYS = ['bingo_device_id', 'bingo_friend_code', 'khelo_seats_v1'];
const FLAG_KEY = 'khelo_recovery_v1'; // { at } once this device has a recovery code
const MOVED_NOTICE_KEY = 'khelo_moved_notice';
const PER_KEY_MAX = 16000;

export function hasRecoveryCode() {
  try { return Boolean(localStorage.getItem(FLAG_KEY)); } catch { return false; }
}
export function setRecoveryFlag(on) {
  try { if (on) localStorage.setItem(FLAG_KEY, JSON.stringify({ at: Date.now() })); else localStorage.removeItem(FLAG_KEY); } catch {}
}

export function collectSnapshot() {
  const out = {};
  for (const k of SYNC_KEYS) {
    try {
      const v = localStorage.getItem(k);
      if (typeof v === 'string' && v.length <= PER_KEY_MAX) out[k] = v;
    } catch {}
  }
  const name = getPersistentPlayerNameSync();
  if (name) out[NAME_KEY] = name.slice(0, 24);
  return out;
}

// Writes a snapshot from the server into this browser; returns the name it carried.
export async function applySnapshot(snapshot, name) {
  const snap = snapshot && typeof snapshot === 'object' ? snapshot : {};
  for (const k of SYNC_KEYS) {
    if (typeof snap[k] !== 'string') continue;
    try { localStorage.setItem(k, snap[k]); } catch {}
  }
  const n = (typeof name === 'string' && name) || (typeof snap[NAME_KEY] === 'string' && snap[NAME_KEY]) || '';
  if (n) await setPersistentPlayerName(n).catch(() => {});
  setRecoveryFlag(true);
  return n;
}

// This device's identity moved to another device: start over as a new player.
export async function resetIdentity() {
  for (const k of [...SYNC_KEYS, ...IDENTITY_KEYS, FLAG_KEY]) {
    try { localStorage.removeItem(k); } catch {}
  }
  await clearPersistentPlayerName().catch(() => {});
  try { localStorage.setItem(MOVED_NOTICE_KEY, '1'); } catch {}
}

export function takeMovedNotice() {
  try {
    const had = localStorage.getItem(MOVED_NOTICE_KEY) === '1';
    if (had) localStorage.removeItem(MOVED_NOTICE_KEY);
    return had;
  } catch { return false; }
}

// Groups of four for reading aloud and typing.
export function formatCode(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  return s.match(/.{1,4}/g)?.join('-') || '';
}
