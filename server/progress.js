// Player progress (XP, level, daily goals, daily challenge, streak), kept per device id. The server
// decides every amount; online rooms are read from the room itself (gameRooms.js onFinished), games
// played on the device are reported and limited by the daily rates and caps (games/progressRules.js).
//   GET  /api/progress?deviceId=…
//   POST /api/progress/report { deviceId, result, vsBot }          a finished Bingo round
//   POST /api/progress/daily  { deviceId, day, moves }             replayed before it counts
import { GAMES } from '../games/registry.js';
import {
  DAILY_XP, GOAL_XP, MIN_GAME_MS, capXp, dailyPlan, gameXp, goalProgress, goalsFor, istDay,
  levelOf, replayDaily, sectionOf, shiftDay, streakOf,
} from '../games/progressRules.js';

export const PROGRESS_KEY = 'progress_data';
const MAX_PLAYERS = 20000;
const KEEP_DAYS = 90;
const BINGO_GAP_MS = 45000;
const DEVICE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const OUTCOMES = ['win', 'loss', 'draw'];

export function createProgress({ load = () => undefined, save = () => {}, loadRules = (id) => GAMES[id].rules(), now = () => Date.now() } = {}) {
  let data = null;
  const store = () => {
    if (!data) {
      const saved = load();
      data = saved && typeof saved.players === 'object' ? saved : { v: 1, players: {} };
    }
    return data;
  };

  function player(deviceId) {
    const players = store().players;
    if (!Object.hasOwn(players, deviceId)) {
      const ids = Object.keys(players);
      if (ids.length >= MAX_PLAYERS) {
        ids.sort((a, b) => players[a].at - players[b].at);
        for (const id of ids.slice(0, 500)) delete players[id];
      }
      players[deviceId] = { xp: 0, at: now(), days: [], solved: [], today: null, seq: 0, last: null };
    }
    const p = players[deviceId];
    const day = istDay(now());
    if (p.today?.day !== day) p.today = { day, xp: 0, offline: 0, games: 0, wins: 0, daily: 0, people: 0, ids: [], sections: {}, goals: [] };
    return p;
  }

  // Adds XP and any goal that the new counts complete, then saves.
  function award(p, gain) {
    const before = levelOf(p.xp).level;
    let xp = capXp(p.today.xp, gain);
    goalsFor(p.today.day).forEach((goal, i) => {
      if (p.today.goals.includes(i) || goalProgress(goal, p.today) < goal.n) return;
      p.today.goals.push(i);
      xp += GOAL_XP;
    });
    p.today.xp += xp;
    p.xp += xp;
    p.at = now();
    if (xp > 0) {
      p.seq += 1;
      const level = levelOf(p.xp).level;
      p.last = { seq: p.seq, xp, levelUp: level > before ? level : 0 };
    }
    save(store());
    return xp;
  }

  const addDay = (list, day) => (list.includes(day) ? list : [...list, day].sort().slice(-KEEP_DAYS));

  function record(deviceId, { gameId, outcome, source, difficulty, durationMs, people = false }) {
    if (!DEVICE_RE.test(String(deviceId)) || !OUTCOMES.includes(outcome) || !sectionOf(gameId)) return 0;
    if (!(Number(durationMs) >= MIN_GAME_MS)) return 0;
    const p = player(deviceId);
    const t = p.today;
    const gain = gameXp({ source, outcome, difficulty, durationMs, earlier: t.offline });
    if (source !== 'online') t.offline += 1;
    t.games += 1;
    if (outcome === 'win') t.wins += 1;
    if (people) t.people += 1;
    if (!t.ids.includes(gameId)) t.ids.push(gameId);
    const section = sectionOf(gameId);
    t.sections[section] = (t.sections[section] || 0) + 1;
    p.days = addDay(p.days, t.day);
    return award(p, gain);
  }

  // gameRooms.js onFinished: every person at the table.
  function recordRoom(room) {
    const result = room?.result;
    if (!result || result.reason === 'error') return;
    const durationMs = now() - (room.startedAt || now());
    const people = room.players.filter((p) => !p.isBot);
    const bot = room.players.find((p) => p.isBot && !p.disguised);
    for (const seat of people) {
      if (seat.left || !seat.deviceId) continue;
      const outcome = result.draw ? 'draw' : result.winners.includes(seat.id) ? 'win' : 'loss';
      // A table with one person counts like any computer game.
      const source = people.length > 1 || room.players.some((p) => p.disguised) ? 'online' : bot ? 'bot' : 'solo';
      record(seat.deviceId, { gameId: room.gameId, outcome, source, difficulty: bot?.difficulty, durationMs, people: people.length > 1 });
    }
  }

  // gameRooms.js g:botResult: a game played on the device.
  function recordOffline(deviceId, { gameId, difficulty, outcome, durationMs, solo }) {
    record(deviceId, { gameId, outcome, difficulty, durationMs, source: solo === true ? 'solo' : 'bot' });
  }

  function reportBingo(deviceId, { result, vsBot, difficulty }) {
    if (!DEVICE_RE.test(String(deviceId)) || !OUTCOMES.includes(result)) return false;
    const p = player(deviceId);
    if (now() - (p.bingoAt || 0) < BINGO_GAP_MS) return false;
    p.bingoAt = now();
    record(deviceId, { gameId: 'bingo', outcome: result, difficulty, durationMs: 60000, source: vsBot ? 'bot' : 'online', people: !vsBot });
    return true;
  }

  // Today's puzzle (yesterday's too, for a solve sent late).
  async function submitDaily(deviceId, day, moves) {
    const today = istDay(now());
    if (!DEVICE_RE.test(String(deviceId)) || (day !== today && day !== shiftDay(today, -1))) return false;
    if (store().players[deviceId]?.solved.includes(day)) return true;
    const rules = await loadRules(dailyPlan(day).gameId);
    if (!replayDaily(rules.default, day, moves)) return false;
    const p = player(deviceId);
    if (p.solved.includes(day)) return true;
    p.solved = addDay(p.solved, day);
    p.days = addDay(p.days, day);
    if (day === today) p.today.daily = 1;
    award(p, DAILY_XP);
    return true;
  }

  function view(deviceId) {
    const day = istDay(now());
    const p = DEVICE_RE.test(String(deviceId)) && Object.hasOwn(store().players, deviceId) ? player(deviceId) : null;
    const counts = p?.today || {};
    return {
      day,
      xp: p?.xp || 0,
      ...levelOf(p?.xp || 0),
      goals: goalsFor(day).map((g) => ({ ...g, progress: goalProgress(g, counts) })),
      streak: streakOf(p?.days || [], day),
      solved: (p?.solved || []).slice(-14),
      dailyStreak: streakOf(p?.solved || [], day).current,
      last: p?.last || null,
    };
  }

  return { record, recordRoom, recordOffline, reportBingo, submitDaily, view };
}

export function registerProgress(app, progress, { ready = Promise.resolve() } = {}) {
  const hits = new Map(); // ip -> [minute, count]
  const limited = (req, res, next) => {
    const minute = Math.floor(Date.now() / 60000);
    if (hits.size > 5000) hits.clear();
    const h = hits.get(req.ip);
    if (!h || h[0] !== minute) hits.set(req.ip, [minute, 1]);
    else if (++h[1] > 90) return res.status(429).json({ success: false });
    return next();
  };
  const route = (handler) => async (req, res) => {
    try {
      await ready;
      await handler(req, res);
    } catch (err) {
      console.warn('[progress]', err?.message);
      res.status(500).json({ success: false });
    }
  };
  app.get('/api/progress', limited, route((req, res) => res.json({ success: true, progress: progress.view(req.query.deviceId) })));
  app.post('/api/progress/report', limited, route((req, res) => {
    const { deviceId, ...body } = req.body || {};
    const counted = progress.reportBingo(deviceId, body);
    res.json({ success: true, counted, progress: progress.view(deviceId) });
  }));
  app.post('/api/progress/daily', limited, route(async (req, res) => {
    const { deviceId, day, moves } = req.body || {};
    const solved = await progress.submitDaily(deviceId, day, moves);
    res.json({ success: solved, progress: progress.view(deviceId) });
  }));
}
