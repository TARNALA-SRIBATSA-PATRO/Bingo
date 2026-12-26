// Levels, daily goals, the daily challenge and streaks: pure rules shared by server/progress.js and
// the client. Everything is earned by playing; levels only unlock avatar frames.
import { seededRng } from './puzzlekit/race.js';
import { SECTION_GAMES } from './progressSections.js';

export const MAX_LEVEL = 100;
export const SOFT_CAP = 500; // XP a day at full rate, then a fifth
export const HARD_CAP = 800;
export const MIN_GAME_MS = 20000; // shorter games earn nothing
export const GOAL_XP = 30;
export const DAILY_XP = 80;

export const xpForLevel = (level) => Math.min(600, 60 + 20 * (level - 1));

export function levelOf(xp) {
  let level = 1;
  let into = Math.max(0, Math.floor(Number(xp) || 0));
  while (level < MAX_LEVEL && into >= xpForLevel(level)) {
    into -= xpForLevel(level);
    level += 1;
  }
  return { level, into, need: level < MAX_LEVEL ? xpForLevel(level) : 0 };
}

export const FRAMES = [
  { id: 'plain', level: 1 },
  { id: 'brass', level: 3 },
  { id: 'rope', level: 8 },
  { id: 'enamel', level: 15 },
  { id: 'inlay', level: 25 },
  { id: 'crest', level: 40 },
];

// YYYY-MM-DD in India.
export const istDay = (at = Date.now()) => new Date(at + 330 * 60000).toISOString().slice(0, 10);

export function shiftDay(day, by) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function sectionOf(gameId) {
  if (gameId === 'bingo') return 'party';
  return Object.keys(SECTION_GAMES).find((k) => SECTION_GAMES[k].split(' ').includes(gameId)) || null;
}

// ---- XP for one finished game -----------------------------------------------------------------
// source: 'online' (a room), 'bot' (against the computer), 'solo'. `earlier` = computer and solo
// games already counted today: the more there are, the less each one gives.
export function gameXp({ source, outcome, difficulty, durationMs, earlier = 0 }) {
  const ms = Number(durationMs) || 0;
  if (ms < MIN_GAME_MS) return 0;
  const length = ms < 60000 ? 0.5 : ms >= 5 * 60000 ? 1.5 : 1;
  const base = 10 + (outcome === 'win' ? 15 : outcome === 'draw' ? 5 : 0);
  let factor = 1;
  if (source === 'bot') factor = difficulty === 'easy' ? 0.4 : difficulty === 'hard' ? 0.9 : 0.6;
  else if (source === 'solo') factor = 0.6;
  if (source !== 'online') factor *= earlier < 5 ? 1 : earlier < 15 ? 0.5 : 0.2;
  return Math.max(1, Math.round(base * length * factor));
}

export function capXp(dayXp, gain) {
  const full = Math.max(0, Math.min(gain, SOFT_CAP - dayXp));
  const rest = Math.round((gain - full) / 5);
  return Math.max(0, Math.min(full + rest, HARD_CAP - dayXp));
}

// ---- Daily goals: three a day, the same for everyone -------------------------------------------
const GOAL_POOLS = [
  [{ id: 'play', n: 3 }, { id: 'different', n: 3 }],
  [{ id: 'win', n: 1 }, { id: 'win', n: 2 }, { id: 'daily', n: 1 }],
  [{ id: 'board', n: 1 }, { id: 'card', n: 1 }, { id: 'brain', n: 2 }, { id: 'quick', n: 2 }, { id: 'party', n: 1 }, { id: 'solitaire', n: 1 }, { id: 'people', n: 1 }],
];

export function goalsFor(day) {
  const days = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  return GOAL_POOLS.map((pool, i) => pool[(days + i * 2) % pool.length]);
}

// counts: { games, wins, daily, people, ids: [], sections: { board: 1 } }
export function goalProgress(goal, counts = {}) {
  const have = goal.id === 'play' ? counts.games
    : goal.id === 'win' ? counts.wins
      : goal.id === 'different' ? counts.ids?.length
        : goal.id === 'daily' ? counts.daily
          : goal.id === 'people' ? counts.people
            : counts.sections?.[goal.id];
  return Math.min(goal.n, have || 0);
}

// ---- Daily challenge: one puzzle per day, the same for everyone --------------------------------
export const DAILY_GAMES = [
  { gameId: 'nonogram', options: { size: 10, autocross: 'on' } },
  { gameId: 'klondike', options: { draw: 1, redeals: 0 } },
  { gameId: 'kakuro', options: { difficulty: 'easy' } },
  { gameId: 'lightsout', options: { difficulty: 'medium' } },
  { gameId: 'slide15', options: { size: 4, tiles: 'numbers' } },
];
export const DAILY_PLAYER = 'me';
export const MAX_DAILY_MOVES = 4000;

export function dailyPlan(day) {
  const days = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  return { day, ...DAILY_GAMES[days % DAILY_GAMES.length] };
}

export const dailyRng = (day) => seededRng(hashString(`khel-mandi-daily:${day}`));

// Arguments for rules.setup, so the server can deal the same puzzle and replay the moves.
export function dailySetupArgs(day) {
  return { players: [DAILY_PLAYER], options: dailyPlan(day).options, rng: dailyRng(day), now: Date.parse(`${day}T00:00:00Z`) };
}

export function replayDaily(rules, day, moves) {
  if (!Array.isArray(moves) || !moves.length || moves.length > MAX_DAILY_MOVES) return false;
  const args = dailySetupArgs(day);
  const ctx = { rng: args.rng, now: args.now };
  let state = rules.setup(args);
  for (const move of moves) {
    if (rules.validate(state, DAILY_PLAYER, move)) return false;
    state = rules.apply(state, DAILY_PLAYER, move, ctx);
  }
  const result = rules.result(state);
  return Boolean(result) && (state.finishedBy === DAILY_PLAYER || result.winners.includes(DAILY_PLAYER));
}

// ---- Streak: days in a row, forgiving one missed day in any seven -------------------------------
// Today not yet played never breaks it. { current, graceReady }
export function streakOf(days, today) {
  const set = new Set(days);
  let day = set.has(today) ? today : shiftDay(today, -1);
  let current = 0;
  let back = 0; // days walked
  let graceAt = -10;
  while (back < 400) {
    if (set.has(day)) current += 1;
    else if (back - graceAt >= 7 && set.has(shiftDay(day, -1))) graceAt = back;
    else break;
    day = shiftDay(day, -1);
    back += 1;
  }
  return { current, graceReady: graceAt < 0 || graceAt >= 7 };
}
