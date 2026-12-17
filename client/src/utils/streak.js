// Daily play streak: consecutive days (India time, like the daily challenge) on which this device
// finished at least one round. A day you have not played yet does not break the streak until it
// ends, so a streak earned through yesterday still shows today. Kept on the device only.
//
// Milestones (3, 7 and 30 days, best streak ever) count as bonus wins toward the card themes
// (utils/cardTheme.js), so a regular player unlocks them sooner. A milestone, once reached, stays.
import { useEffect, useState } from 'react';
import { ROUND_EVENT, getRounds } from './stats';

const KEY = 'bingo_streak_v1';
const KEEP_DAYS = 45;
export const STREAK_EVENT = 'bingo:streak-change';

export const STREAK_MILESTONES = [
  { days: 3, bonusWins: 2 },
  { days: 7, bonusWins: 5 },
  { days: 30, bonusWins: 15 }
];

// YYYY-MM-DD for the day in India (UTC+5:30, no daylight saving).
export function istDayKey(at = Date.now()) {
  const t = typeof at === 'number' ? at : new Date(at).getTime();
  return new Date(t + 330 * 60000).toISOString().slice(0, 10);
}

export function previousDayKey(key) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Days in a row ending today, or ending yesterday when today has no round yet.
export function computeStreak(days, today = istDayKey()) {
  const set = new Set(days);
  let k = set.has(today) ? today : previousDayKey(today);
  let n = 0;
  while (set.has(k)) {
    n++;
    k = previousDayKey(k);
  }
  return n;
}

// Longest run of consecutive days in a list of day keys.
export function longestRun(days) {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const k of sorted) {
    run = prev && previousDayKey(k) === prev ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return best;
}

// Bonus wins toward card themes for the best streak reached.
export function streakBonusWins(best) {
  let bonus = 0;
  for (const m of STREAK_MILESTONES) if (best >= m.days) bonus = m.bonusWins;
  return bonus;
}

// The next milestone above a streak, or null after the last one.
export function nextMilestone(streak) {
  return STREAK_MILESTONES.find(m => m.days > streak) || null;
}

// Adds a day to the stored record (pure). Returns the new record.
export function addDay(record, key) {
  const days = Array.isArray(record?.days) ? record.days.filter(d => typeof d === 'string') : [];
  if (!days.includes(key)) days.push(key);
  days.sort();
  const kept = days.slice(-KEEP_DAYS);
  const best = Math.max(Number(record?.best) || 0, longestRun(kept));
  return { days: kept, best };
}

// ---- Device storage ------------------------------------------------------------------------
function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && Array.isArray(raw.days)) return { days: raw.days.filter(d => typeof d === 'string'), best: Number(raw.best) || 0 };
  } catch {}
  return null;
}

function write(record) {
  try { localStorage.setItem(KEY, JSON.stringify(record)); } catch {}
  try { window.dispatchEvent(new Event(STREAK_EVENT)); } catch {}
}

// First use on a device that already has stats: seed the days from the recorded rounds.
function load() {
  const saved = read();
  if (saved) return saved;
  let record = { days: [], best: 0 };
  try {
    for (const r of getRounds()) if (r.result !== 'left' && r.at) record = addDay(record, istDayKey(r.at));
  } catch {}
  try { localStorage.setItem(KEY, JSON.stringify(record)); } catch {}
  return record;
}

export function noteRoundFinished(at = Date.now()) {
  const before = load();
  const key = istDayKey(at);
  if (before.days.includes(key)) return;
  write(addDay(before, key));
}

// { current, best, playedToday, bonusWins, next }
export function getStreak(now = Date.now()) {
  const record = load();
  const today = istDayKey(now);
  const current = computeStreak(record.days, today);
  const best = Math.max(record.best, current);
  return {
    current,
    best,
    playedToday: record.days.includes(today),
    bonusWins: streakBonusWins(best),
    next: nextMilestone(current)
  };
}

export function useStreak() {
  const [streak, setStreak] = useState(getStreak);
  useEffect(() => {
    const sync = () => setStreak(getStreak());
    window.addEventListener(STREAK_EVENT, sync);
    window.addEventListener('storage', sync);
    // The day can change while the app stays open.
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(STREAK_EVENT, sync);
      window.removeEventListener('storage', sync);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return streak;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener(ROUND_EVENT, (e) => {
    const r = e?.detail;
    if (r && r.result !== 'left') noteRoundFinished(r.at || Date.now());
  });
}
