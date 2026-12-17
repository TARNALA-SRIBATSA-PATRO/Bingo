// Daily challenge: one bot game a day that is the same for everyone. The bot's card, the card the
// player is offered and every bot call are derived from the date in India (Asia/Kolkata), so two
// players who make the same calls see the same game. The first finished game of the day is the
// scored attempt; any more are practice. Results, the day's best and the streak stay on the device.
import { generateBotBoard, getBotNextMove } from './botEngine';
import { t, getLang } from '../i18n/index.js';

const STORE_KEY = 'bingo_daily';
const KEEP_DAYS = 60;
export const DAILY_DIFFICULTY = 'intermediate';
export const DAILY_STYLE = 'balanced';

// YYYY-MM-DD for the day in India.
export function dailyKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    const ist = new Date(date.getTime() + 330 * 60000);
    return ist.toISOString().slice(0, 10);
  }
}

function previousKey(key) {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// "17 Dec 2026"
export function dailyLabel(key) {
  const d = new Date(`${key}T12:00:00Z`);
  try {
    return new Intl.DateTimeFormat(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
  } catch {
    return key;
  }
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Small seeded generator (mulberry32).
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngFor(key, salt) {
  return seededRng(hashString(`bingo-daily:${key}:${salt}`));
}

// { key, botBoard, suggestedBoard } for a day.
export function dailySetup(key = dailyKey()) {
  const botBoard = generateBotBoard('pro', rngFor(key, 'bot-card'));
  const rng = rngFor(key, 'your-card');
  const nums = Array.from({ length: 25 }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  const suggestedBoard = Array.from({ length: 5 }, (_, r) => nums.slice(r * 5, r * 5 + 5));
  return { key, botBoard, suggestedBoard };
}

// The bot's call for the day, given the calls so far. Depends only on the day and the calls.
export function dailyBotMove(key, botBoard, calledNumbers = []) {
  const rng = rngFor(key, `call:${calledNumbers.join(',')}`);
  return getBotNextMove({ botBoard, calledNumbers, difficulty: DAILY_DIFFICULTY, style: DAILY_STYLE, rng });
}

// ---------------------------------------------------------------------------------------------
// Results on this device: { days: { [key]: { scored: { calls, won, at, attempt }, best, played } } }
// ---------------------------------------------------------------------------------------------
function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (raw && typeof raw === 'object' && raw.days && typeof raw.days === 'object') return raw;
  } catch {}
  return { days: {} };
}

function write(data) {
  const keys = Object.keys(data.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete data.days[k];
  try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch {}
}

export const DAILY_CHANGED_EVENT = 'bingo:daily-changed';

/**
 * Record a finished daily game. `attempt` identifies the game (room id and round) so repeated
 * calls for the same game change nothing. Returns { scored, practice, calls, won, best, streak }.
 */
export function recordDailyResult({ key, attempt, calls, won }) {
  const data = read();
  const day = data.days[key] || { scored: null, best: null, played: [] };
  day.played = Array.isArray(day.played) ? day.played : [];
  const seen = day.played.includes(attempt);
  if (!seen) {
    day.played = [...day.played, attempt].slice(-20);
    if (!day.scored) day.scored = { calls, won: Boolean(won), at: Date.now(), attempt };
    if (won && (day.best === null || calls < day.best)) day.best = calls;
    data.days[key] = day;
    write(data);
    try { window.dispatchEvent(new Event(DAILY_CHANGED_EVENT)); } catch {}
  }
  return {
    ...dailySummary(key),
    practice: day.scored ? day.scored.attempt !== attempt : false,
    calls,
    won: Boolean(won)
  };
}

// Consecutive days, ending today or yesterday, with a scored attempt.
function streakFrom(data, key) {
  let k = data.days[key]?.scored ? key : previousKey(key);
  let n = 0;
  while (data.days[k]?.scored) {
    n++;
    k = previousKey(k);
  }
  return n;
}

// { key, scored, best, streak } for a day (today by default).
export function dailySummary(key = dailyKey()) {
  const data = read();
  const day = data.days[key] || null;
  return { key, scored: day?.scored || null, best: day?.best ?? null, streak: streakFrom(data, key) };
}

// The words for a result: "Bingo in 18 calls" or "No bingo in 22 calls".
export function dailyResultText(calls, won) {
  return won ? t('daily.resultWin', { calls }) : t('daily.resultLoss', { calls });
}

export function dailyShareText({ key, calls, won, streak }) {
  const streakText = streak > 1 ? t('daily.shareStreak', { count: streak }) : '';
  return t('daily.share', { date: dailyLabel(key), result: dailyResultText(calls, won), streak: streakText });
}
