// The daily challenge on this device: which puzzle, the moves made so far (kept so a reload
// continues), and sending a solve to the server, which replays it before it counts.
import { dailyPlan, istDay, replayDaily } from '../../../games/progressRules.js';
import { getDeviceId } from '../utils/identity';

const MOVES_KEY = 'khelo_daily_moves';
const PENDING_KEY = 'khelo_daily_pending';
export const PROGRESS_EVENT = 'khelo:progress-changed';

const read = (key) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
};
const write = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

export const dailyPath = (day = istDay()) => `/play/${dailyPlan(day).gameId}/bot?daily=${day}&n=0`;

// The plan when the address is today's challenge for this game, else null.
export function dailyFromSearch(gameId, search) {
  const day = new URLSearchParams(search).get('daily');
  if (day !== istDay()) return null;
  const plan = dailyPlan(day);
  return plan.gameId === gameId ? plan : null;
}

export function dailyMoves(day) {
  const saved = read(MOVES_KEY);
  return saved?.day === day && Array.isArray(saved.moves) ? saved.moves : [];
}
export const keepDailyMoves = (day, moves) => write(MOVES_KEY, { day, moves });

// The day solved on this device (also while the server has not heard yet).
export const solvedHere = () => read(PENDING_KEY)?.day || null;

export function finishDaily(rules, day, moves) {
  if (!replayDaily(rules, day, moves)) return false;
  write(PENDING_KEY, { day, moves });
  sendDaily();
  return true;
}

// Sends a kept solve; safe to call again until the server takes it.
export async function sendDaily() {
  const pending = read(PENDING_KEY);
  if (!pending?.moves) return;
  try {
    const res = await fetch('/api/progress/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: getDeviceId(), ...pending })
    });
    if (!res.ok) return;
    // Taken or refused, it is not sent again.
    write(PENDING_KEY, { day: pending.day });
    window.dispatchEvent(new Event(PROGRESS_EVENT));
  } catch {}
}
