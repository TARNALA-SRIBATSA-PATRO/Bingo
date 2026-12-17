// Device-local player record: one entry per finished round (bot and multiplayer). Nothing leaves
// the device. Screens read with getStats / useStats; GameContext records through
// hooks/useGameFeedback.js.
import { useEffect, useState } from 'react';
import { t } from '../i18n/index.js';

const KEY = 'bingo_stats_v1';
const EVENT = 'bingo:stats-change';
export const STATS_EVENT = EVENT;
const MAX_ROUNDS = 500;
const MAX_KEYS = 200;

// result: 'win' | 'loss' | 'draw' | 'left'
// mode: 'bot-beginner' | 'bot-intermediate' | 'bot-pro' | 'multiplayer'
function empty() {
  return { rounds: [], keys: [] };
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || !Array.isArray(parsed.rounds)) return empty();
    // Drop anything malformed (an old format, a hand edit) rather than failing on it later.
    const rounds = parsed.rounds.filter(r => r && typeof r === 'object' && ['win', 'loss', 'draw', 'left'].includes(r.result));
    const keys = Array.isArray(parsed.keys) ? parsed.keys.filter(k => typeof k === 'string') : [];
    return { rounds, keys };
  } catch {
    return empty();
  }
}

function write(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  try { window.dispatchEvent(new Event(EVENT)); } catch {}
}

// Record one round. `key` identifies the round (room and round number) so a round seen twice (a
// reconnect, a rebuilt result) counts once. Returns false when it was already recorded.
// Optional: gameMode ('classic' | 'speed' | 'blitz' | 'pattern'), host (you hosted the room), daily
// (the daily challenge); read by utils/achievements.js.
export function recordRound({ key, result, mode, calls = null, lines = null, at = Date.now(), gameMode = null, host = false, daily = false }) {
  if (!['win', 'loss', 'draw', 'left'].includes(result)) return false;
  const data = read();
  if (key && data.keys.includes(key)) return false;
  const round = {
    result,
    mode: mode || 'multiplayer',
    calls: Number.isFinite(calls) ? calls : null,
    lines: Number.isFinite(lines) ? lines : null,
    at,
    ...(gameMode && gameMode !== 'classic' ? { gameMode: String(gameMode).slice(0, 12) } : {}),
    ...(host ? { host: true } : {}),
    ...(daily ? { daily: true } : {})
  };
  data.rounds.push(round);
  if (data.rounds.length > MAX_ROUNDS) data.rounds = data.rounds.slice(-MAX_ROUNDS);
  if (key) data.keys = [...data.keys, key].slice(-MAX_KEYS);
  write(data);
  // One event per new round (stats screens listen to STATS_EVENT; streaks and achievements to this).
  try { window.dispatchEvent(new CustomEvent(ROUND_EVENT, { detail: round })); } catch {}
  return true;
}

export const ROUND_EVENT = 'bingo:round-recorded';

// Every recorded round, oldest first (a copy).
export function getRounds() {
  return read().rounds;
}

export function resetStats() {
  write(empty());
}

export function isBotMode(mode) {
  return typeof mode === 'string' && mode.startsWith('bot');
}

export function modeLabel(mode) {
  if (mode === 'bot-beginner') return t('stats.mode.botBeginner');
  if (mode === 'bot-intermediate') return t('stats.mode.botIntermediate');
  if (mode === 'bot-pro') return t('stats.mode.botPro');
  if (isBotMode(mode)) return t('stats.mode.bot');
  return t('stats.mode.multi');
}

function summarize(rounds) {
  const played = rounds.length;
  const wins = rounds.filter(r => r.result === 'win').length;
  const losses = rounds.filter(r => r.result === 'loss').length;
  const draws = rounds.filter(r => r.result === 'draw').length;
  const left = rounds.filter(r => r.result === 'left').length;
  let best = 0;
  let run = 0;
  for (const r of rounds) {
    if (r.result === 'win') { run += 1; best = Math.max(best, run); }
    else run = 0;
  }
  const winCalls = rounds.filter(r => r.result === 'win' && Number.isFinite(r.calls)).map(r => r.calls);
  return {
    played,
    wins,
    losses,
    draws,
    left,
    winRate: played ? Math.round((wins / played) * 100) : 0,
    currentStreak: run,
    bestStreak: best,
    fastestWin: winCalls.length ? Math.min(...winCalls) : null
  };
}

export function getStats() {
  const { rounds } = read();
  return {
    all: summarize(rounds),
    bot: summarize(rounds.filter(r => isBotMode(r.mode))),
    multiplayer: summarize(rounds.filter(r => !isBotMode(r.mode))),
    recent: rounds.slice(-10).reverse()
  };
}

export function getTotalWins() {
  return read().rounds.filter(r => r.result === 'win').length;
}

// Rounds finished in [from, to) (ms), for seasonal event goals (utils/seasonalEvent.js).
export function getRoundsBetween(from, to) {
  return read().rounds.filter(r => Number.isFinite(r.at) && r.at >= from && r.at < to);
}

export function useStats() {
  const [stats, setStats] = useState(getStats);
  useEffect(() => {
    const sync = () => setStats(getStats());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return stats;
}
