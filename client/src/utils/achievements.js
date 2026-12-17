// Achievements: small goals checked after each recorded round (utils/stats.js ROUND_EVENT), after
// a daily challenge result, and when a friend is added. Unlocks are kept on the device and stay
// unlocked even if the stats are reset. A new unlock fires ACHIEVEMENT_EVENT; components/
// ProgressLayer.jsx shows the toast and plays the haptic.
//
// Quick match games against a computer opponent are recorded as bot games (mode 'bot-<level>'), so
// they count toward the bot goals.
import { useEffect, useState } from 'react';
import { ROUND_EVENT, getRounds } from './stats';
import { DAILY_CHANGED_EVENT, dailySummary } from './dailyChallenge';
import { tOr } from '../i18n/index.js';

const KEY = 'bingo_achievements_v1';
export const ACHIEVEMENT_EVENT = 'bingo:achievement';
export const ACHIEVEMENTS_CHANGED_EVENT = 'bingo:achievements-change';

const isWin = r => r.result === 'win';
const isBot = r => typeof r.mode === 'string' && r.mode.startsWith('bot');
const isHardBot = r => r.mode === 'bot-pro' || r.mode === 'bot-hard';
const played = r => r.result !== 'left';

function bestWinRun(rounds) {
  let best = 0;
  let run = 0;
  for (const r of rounds) {
    if (isWin(r)) { run += 1; best = Math.max(best, run); }
    else run = 0;
  }
  return best;
}

const count = (rounds, fn) => rounds.reduce((n, r) => n + (fn(r) ? 1 : 0), 0);

// icon: a key into components/AchievementIcon.jsx. value(ctx) returns how far along it is; the
// goal is met when value >= target.
export const ACHIEVEMENTS = [
  { id: 'first-win', label: 'First win', desc: 'Win a round', icon: 'trophy', target: 1,
    value: ({ rounds }) => count(rounds, isWin) },
  { id: 'quick-win', label: 'Quick finish', desc: 'Win in 15 calls or fewer', icon: 'bolt', target: 1,
    value: ({ rounds }) => count(rounds, r => isWin(r) && Number.isFinite(r.calls) && r.calls > 0 && r.calls <= 15) },
  { id: 'three-row', label: 'Hat trick', desc: 'Win 3 rounds in a row', icon: 'flame', target: 3,
    value: ({ rounds }) => bestWinRun(rounds) },
  { id: 'beat-pro', label: 'Bot breaker', desc: 'Beat the pro bot', icon: 'bot', target: 1,
    value: ({ rounds }) => count(rounds, r => isWin(r) && isHardBot(r)) },
  { id: 'blitz-win', label: 'Blitz winner', desc: 'Win a Blitz round', icon: 'bolt', target: 1,
    value: ({ rounds }) => count(rounds, r => isWin(r) && r.gameMode === 'blitz') },
  { id: 'pattern-win', label: 'Pattern maker', desc: 'Win a Pattern round', icon: 'grid', target: 1,
    value: ({ rounds }) => count(rounds, r => isWin(r) && r.gameMode === 'pattern') },
  { id: 'multi-10', label: 'Regular', desc: 'Play 10 multiplayer rounds', icon: 'people', target: 10,
    value: ({ rounds }) => count(rounds, r => played(r) && !isBot(r)) },
  { id: 'daily-7', label: 'Every day', desc: 'Play the daily challenge 7 days in a row', icon: 'calendar', target: 7,
    value: ({ dailyStreak }) => dailyStreak || 0 },
  { id: 'friend', label: 'Good company', desc: 'Add a friend', icon: 'people', target: 1,
    value: ({ friendAdded }) => (friendAdded ? 1 : 0) },
  { id: 'host-win', label: 'House rules', desc: 'Win a round in a room you host', icon: 'crown', target: 1,
    value: ({ rounds }) => count(rounds, r => isWin(r) && r.host && !isBot(r)) }
];

// Pure: progress for every achievement. ctx = { rounds, dailyStreak, friendAdded }.
// Returns [{ id, label, desc, icon, target, progress, done }].
export function evaluateAchievements(ctx) {
  const safe = { rounds: Array.isArray(ctx?.rounds) ? ctx.rounds.filter(Boolean) : [], dailyStreak: ctx?.dailyStreak || 0, friendAdded: Boolean(ctx?.friendAdded) };
  return ACHIEVEMENTS.map(a => {
    const v = Math.max(0, Number(a.value(safe)) || 0);
    return { id: a.id, label: a.label, desc: a.desc, icon: a.icon, target: a.target, progress: Math.min(v, a.target), done: v >= a.target };
  });
}

// Pure: ids met now that are not in `unlocked` yet.
export function newlyUnlocked(evaluated, unlocked = {}) {
  return evaluated.filter(a => a.done && !unlocked[a.id]).map(a => a.id);
}

// ---- Device storage: { unlocked: { [id]: at }, friend: bool } ------------------------------
function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object' && raw.unlocked && typeof raw.unlocked === 'object') return raw;
  } catch {}
  return null;
}

function write(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  try { window.dispatchEvent(new Event(ACHIEVEMENTS_CHANGED_EVENT)); } catch {}
}

function context(data) {
  let dailyStreak = 0;
  try { dailyStreak = dailySummary().streak || 0; } catch {}
  let rounds = [];
  try { rounds = getRounds(); } catch {}
  return { rounds, dailyStreak, friendAdded: Boolean(data?.friend) };
}

// Check now and unlock what is met. The first check on a device (no saved record) unlocks
// silently, so goals met before this feature existed do not arrive as a burst of toasts.
export function checkAchievements() {
  const saved = read();
  const data = saved || { unlocked: {}, friend: false };
  const fresh = newlyUnlocked(evaluateAchievements(context(data)), data.unlocked);
  if (!fresh.length) {
    if (!saved) write(data);
    return [];
  }
  const at = Date.now();
  for (const id of fresh) data.unlocked[id] = at;
  write(data);
  if (saved) {
    for (const id of fresh) {
      const a = ACHIEVEMENTS.find(x => x.id === id);
      try { window.dispatchEvent(new CustomEvent(ACHIEVEMENT_EVENT, { detail: { id, label: tOr(`ach.${id}`, a.label) } })); } catch {}
    }
  }
  return saved ? fresh : [];
}

// A friend was added (request accepted either way, or the server says you have one).
export function markFriendAdded() {
  const data = read() || { unlocked: {}, friend: false };
  if (data.friend) return;
  data.friend = true;
  write(data);
  checkAchievements();
}

export function hasFriendAchievement() {
  return Boolean(read()?.friend);
}

// [{ ...evaluated, unlockedAt }] for the Profile sheet.
export function getAchievements() {
  const data = read() || { unlocked: {}, friend: false };
  return evaluateAchievements(context(data)).map(a => {
    const unlockedAt = data.unlocked[a.id] || null;
    // Once unlocked it stays unlocked, even after a stats reset.
    return unlockedAt ? { ...a, done: true, progress: a.target, unlockedAt } : { ...a, unlockedAt: null };
  });
}

export function useAchievements(enabled = true) {
  const [list, setList] = useState(() => (enabled ? getAchievements() : []));
  useEffect(() => {
    if (!enabled) return undefined;
    const sync = () => setList(getAchievements());
    sync();
    window.addEventListener(ACHIEVEMENTS_CHANGED_EVENT, sync);
    window.addEventListener(ROUND_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(ACHIEVEMENTS_CHANGED_EVENT, sync);
      window.removeEventListener(ROUND_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [enabled]);
  return list;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  // Seed the record at start-up (silently), so the first round played after this shows its toast.
  try { if (typeof localStorage !== 'undefined' && !read()) checkAchievements(); } catch {}
  window.addEventListener(ROUND_EVENT, () => checkAchievements());
  window.addEventListener(DAILY_CHANGED_EVENT, () => checkAchievements());
}
