// Per-game record on this device (played, won, lost, draw, current and best streak), like
// utils/stats.js does for Bingo. Nothing leaves the device. Seats for online rooms are kept here
// too so a reload or a dropped connection takes the same seat back.
import { useEffect, useState } from 'react';

const KEY = 'khelo_stats_v1';
const SEATS_KEY = 'khelo_seats_v1';
const EVENT = 'khelo:stats-change';
const MAX_KEYS = 200;
const MAX_LOG = 500;
const SEAT_TTL_MS = 6 * 60 * 60 * 1000;
const ID_RE = /^[a-z0-9]{2,20}$/;

function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

const empty = () => ({ played: 0, won: 0, lost: 0, draw: 0, streak: 0, best: 0 });

export function getGameStats(gameId) {
  const all = readJson(KEY, {});
  const s = all.games && all.games[gameId];
  return s && typeof s === 'object' ? { ...empty(), ...s } : empty();
}

// result: 'win' | 'loss' | 'draw'. `key` makes a game count once (room code and round).
export function recordGameResult(gameId, result, key) {
  if (!ID_RE.test(String(gameId)) || !['win', 'loss', 'draw'].includes(result)) return false;
  const all = readJson(KEY, {});
  const keys = Array.isArray(all.keys) ? all.keys : [];
  if (key && keys.includes(key)) return false;
  const games = all.games && typeof all.games === 'object' ? all.games : {};
  const s = { ...empty(), ...(games[gameId] || {}) };
  s.played += 1;
  if (result === 'win') { s.won += 1; s.streak += 1; s.best = Math.max(s.best, s.streak); }
  else if (result === 'loss') { s.lost += 1; s.streak = 0; }
  else s.draw += 1;
  games[gameId] = s;
  // Dated results (seasonal event goals count wins in every game, utils/seasonalEvent.js).
  const at = Date.now();
  const log = Array.isArray(all.log) ? all.log.filter(e => e && typeof e.at === 'number') : [];
  log.push({ g: gameId, r: result, at, bot: typeof key === 'string' && key.startsWith('local:') });
  writeJson(KEY, { games, keys: key ? [...keys, key].slice(-MAX_KEYS) : keys, log: log.slice(-MAX_LOG) });
  try { window.dispatchEvent(new Event(EVENT)); } catch {}
  // The new games intro pushes stop once a game other than Bingo was played (utils/pushPrefs.js).
  import('../utils/pushPrefs').then(m => m.reportPlayedOther()).catch(() => {});
  return true;
}

// Results finished in [from, to) ms: [{ g, r, at, bot }], oldest first.
export function getGameResultsBetween(from, to) {
  const all = readJson(KEY, {});
  const log = Array.isArray(all.log) ? all.log : [];
  return log.filter(e => e && typeof e.at === 'number' && e.at >= from && e.at < to && ['win', 'loss', 'draw'].includes(e.r));
}

export const GAME_STATS_EVENT = EVENT;

export function useGameStats(gameId) {
  const [stats, setStats] = useState(() => getGameStats(gameId));
  useEffect(() => {
    setStats(getGameStats(gameId));
    const on = () => setStats(getGameStats(gameId));
    window.addEventListener(EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, [gameId]);
  return stats;
}

export function saveSeat(code, seat) {
  const all = readJson(SEATS_KEY, {});
  const now = Date.now();
  for (const [k, v] of Object.entries(all)) if (!v || now - (v.at || 0) > SEAT_TTL_MS) delete all[k];
  all[code] = { playerId: seat.playerId, token: seat.token, gameId: seat.gameId, at: now };
  writeJson(SEATS_KEY, all);
}

export function getSeat(code) {
  const v = readJson(SEATS_KEY, {})[code];
  return v && Date.now() - (v.at || 0) < SEAT_TTL_MS ? v : null;
}

export function dropSeat(code) {
  const all = readJson(SEATS_KEY, {});
  delete all[code];
  writeJson(SEATS_KEY, all);
}

// Offline bot results waiting for a connection (admin numbers only).
const PENDING_KEY = 'khelo_bot_results_v1';
export function queueBotResult(entry) {
  const list = readJson(PENDING_KEY, { list: [] }).list || [];
  writeJson(PENDING_KEY, { list: [...list, entry].slice(-20) });
}
export function takeBotResults() {
  const list = readJson(PENDING_KEY, { list: [] }).list || [];
  if (list.length) writeJson(PENDING_KEY, { list: [] });
  return list;
}
