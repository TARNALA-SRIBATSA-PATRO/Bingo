// Air Hockey rules module. Pure, dependency-free, deterministic given rng and now.
//
// Two ways to play, chosen by the platform honestly rather than faked:
//
// LIVE (real time, first to N goals). Real air hockey needs both mallets moving 60+ times a second
// with a few milliseconds of delay. The room platform sends at most 8 moves a second per player
// and room updates at most every 100 ms, so a fair online live match is not possible on it. Live
// play therefore runs entirely on one device: against the bot, or two people sharing the screen
// (split screen). The board runs the physics (physics.js) and reports each goal as a move; this is
// only allowed when every other seat is a bot of this same device (an offline game: the human
// seat is 'me' and the others 'bot-...', which the server never hands out), so nobody can report
// goals against another person.
//
// SHOOTOUT (turn based, fair online). Anywhere else (rooms with friends, quick match) the game is a
// penalty shootout, settled by the server: players take turns to shoot; the shooter picks where
// to strike from and the aim and power, the keeper secretly picks where to stand on the crease.
// Both picks are hidden until both are in, then the server runs the same deterministic physics.
// Most goals after the regulation kicks wins, then sudden death.

import { kick, SHOT_X_MIN, SHOT_X_MAX, KEEP_MIN, KEEP_MAX, W, H } from './physics.js';

export const SHOW_MS = 1800;
export const MAX_SUDDEN = 10;
const OPTIONS = {
  mode: { values: ['live', 'shootout'], default: 'live' },
  goals: { values: [5, 7], default: 5 },
  kicks: { values: [3, 5], default: 5 },
  versus: { values: ['bot', 'friend'], default: 'bot' },
  pickTime: { values: [10, 15, 20], default: 15 },
};

function pickOption(name, raw) {
  const o = OPTIONS[name];
  if (raw === undefined || raw === null) return o.default;
  const v = typeof o.default === 'number' ? Number(raw) : String(raw);
  if (!o.values.includes(v)) throw new Error(`bad-option-${name}`);
  return v;
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const other = (state, id) => state.players.find((p) => p !== id);
const r4 = (v) => Math.round(v * 10000) / 10000;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

// An offline game on this device: the human is 'me' and the other seat is a local bot.
export function isLocalSeating(players) {
  return players.length === 2 && players[0] === 'me' && /^bot-[a-z0-9-]{1,40}$/.test(players[1]);
}

// ---- shootout -------------------------------------------------------------------------------
function startKick(state, now) {
  const k = state.kicks.length;
  const shooter = state.players[k % 2];
  state.cur = { shooter, keeper: other(state, shooter), shot: null, guard: null };
  state.phase = 'pick';
  state.deadline = now + state.options.pickTime * 1000;
  return state;
}

function goalsOf(state, id) { return state.kicks.filter((k) => k.shooter === id && k.goal).length; }
function shotsOf(state, id) { return state.kicks.filter((k) => k.shooter === id).length; }

// Is the shootout decided? Returns the winner id, 'draw', or null.
function decided(state) {
  const [a, b] = state.players;
  const n = state.options.kicks;
  const ga = goalsOf(state, a), gb = goalsOf(state, b);
  const sa = shotsOf(state, a), sb = shotsOf(state, b);
  if (sa <= n && sb <= n) {
    // regulation: stop as soon as one side cannot catch up
    if (ga > gb + (n - sb)) return a;
    if (gb > ga + (n - sa)) return b;
    if (sa === n && sb === n && ga !== gb) return ga > gb ? a : b;
    return null;
  }
  // sudden death: after each pair
  if (sa === sb) {
    if (ga !== gb) return ga > gb ? a : b;
    if (sa >= n + MAX_SUDDEN) return 'draw';
  }
  return null;
}

function resolveKick(state, now) {
  const c = state.cur;
  const r = kick(c.shot.x, c.shot.angle, c.shot.power, c.guard.x);
  const animMs = Math.round(r.steps * 1000 / 240) + 200;
  state.moves += 1;
  state.kicks.push({ n: state.moves, shooter: c.shooter, keeper: c.keeper, shot: { ...c.shot }, guard: c.guard.x, goal: r.goal, saved: r.saved, auto: c.auto || [], animMs });
  state.cur = null;
  const w = decided(state);
  if (w) {
    state.phase = 'over';
    state.winner = w === 'draw' ? null : w;
    state.draw = w === 'draw';
    state.deadline = null;
    state.finalShowUntil = now + animMs + SHOW_MS;
    return state;
  }
  state.phase = 'show';
  state.deadline = now + animMs + SHOW_MS;
  return state;
}

function validShot(m) {
  const keys = Object.keys(m).sort().join(',');
  if (keys !== 'angle,power,type,x') return 'bad-move';
  if (!num(m.x) || !num(m.angle) || !num(m.power)) return 'bad-move';
  if (m.x < SHOT_X_MIN || m.x > SHOT_X_MAX) return 'bad-spot';
  if (m.angle < 190 || m.angle > 350) return 'bad-angle';
  if (m.power < 0.15 || m.power > 1) return 'bad-power';
  return null;
}
function validGuard(m) {
  const keys = Object.keys(m).sort().join(',');
  if (keys !== 'type,x') return 'bad-move';
  if (!num(m.x)) return 'bad-move';
  if (m.x < KEEP_MIN || m.x > KEEP_MAX) return 'bad-spot';
  return null;
}

const game = {
  id: 'airhockey',
  minPlayers: 2,
  maxPlayers: 2,
  options: OPTIONS,

  setup({ players, options = {}, now = 0 }) {
    if (!Array.isArray(players) || players.length !== 2) throw new Error('bad-players');
    const ids = players.map(String);
    if (ids[0] === ids[1]) throw new Error('bad-players');
    const opts = {};
    for (const k of Object.keys(OPTIONS)) opts[k] = pickOption(k, options[k]);
    const local = isLocalSeating(ids);
    const mode = opts.mode === 'live' && local ? 'live' : 'shootout';
    const state = {
      players: ids,
      options: opts,
      mode,
      // asked for live play somewhere it cannot be fair (online): the shootout instead, and the board says so
      fallback: opts.mode === 'live' && !local,
      moves: 0,
      winner: null,
      draw: false,
      left: null,
      deadline: null,
    };
    if (mode === 'live') {
      state.phase = 'play';
      state.score = { [ids[0]]: 0, [ids[1]]: 0 };
      state.point = 0;
      state.serve = 0; // seat that serves the next point (the one who conceded)
      state.lastGoal = null;
      return state;
    }
    state.kicks = [];
    return startKick(state, now);
  },

  view(state, playerId) {
    const v = {
      mode: state.mode,
      fallback: state.fallback,
      phase: state.phase,
      players: state.players.slice(),
      versus: state.options.versus,
      goals: state.options.goals,
      kicksEach: state.options.kicks,
      pickTime: state.options.pickTime,
      winner: state.winner,
      draw: !!state.draw,
      leftBy: state.left,
      deadline: state.deadline,
      geo: { w: W, h: H },
    };
    if (state.mode === 'live') {
      return { ...v, score: { ...state.score }, point: state.point, serve: state.serve, lastGoal: state.lastGoal ? { ...state.lastGoal } : null };
    }
    const c = state.cur;
    v.kicks = state.kicks.map((k) => clone(k));
    v.score = Object.fromEntries(state.players.map((p) => [p, goalsOf(state, p)]));
    v.cur = c ? {
      shooter: c.shooter,
      keeper: c.keeper,
      // each player sees only their own pick; the other side's pick is just "ready"
      shot: playerId === c.shooter && c.shot ? { ...c.shot } : null,
      guard: playerId === c.keeper && c.guard ? { ...c.guard } : null,
      shotIn: !!c.shot,
      guardIn: !!c.guard,
    } : null;
    return v;
  },

  actors(state) {
    if (state.phase === 'over') return [];
    if (state.mode === 'live') return state.phase === 'play' ? [state.players[0]] : [];
    if (state.phase !== 'pick' || !state.cur) return [];
    const out = [];
    if (!state.cur.shot) out.push(state.cur.shooter);
    if (!state.cur.guard) out.push(state.cur.keeper);
    return out;
  },

  validate(state, playerId, move) {
    if (state.phase === 'over') return 'game-over';
    if (!state.players.includes(playerId)) return 'not-a-player';
    if (!move || typeof move !== 'object' || Array.isArray(move)) return 'bad-move';
    if (state.mode === 'live') {
      // Only the device running the match reports goals, and only in an offline game.
      if (playerId !== state.players[0] || !isLocalSeating(state.players)) return 'not-your-turn';
      const keys = Object.keys(move).sort().join(',');
      if (keys !== 'n,scorer,type' || move.type !== 'goal') return 'bad-move';
      if (move.n !== state.point + 1) return 'stale-goal';
      if (!state.players.includes(move.scorer)) return 'bad-move';
      return null;
    }
    if (state.phase !== 'pick' || !state.cur) return 'not-picking';
    const c = state.cur;
    if (playerId === c.shooter) {
      if (c.shot) return 'already-picked';
      if (move.type !== 'shoot') return 'bad-move';
      return validShot(move);
    }
    if (playerId === c.keeper) {
      if (c.guard) return 'already-picked';
      if (move.type !== 'guard') return 'bad-move';
      return validGuard(move);
    }
    return 'not-your-turn';
  },

  apply(state, playerId, move, { now = 0 } = {}) {
    const err = game.validate(state, playerId, move);
    if (err) throw new Error(err);
    const s = clone(state);
    if (s.mode === 'live') {
      s.score[move.scorer] += 1;
      s.point += 1;
      s.moves += 1;
      const conceded = other(s, move.scorer);
      s.serve = s.players.indexOf(conceded);
      s.lastGoal = { n: s.point, scorer: move.scorer };
      if (s.score[move.scorer] >= s.options.goals) { s.phase = 'over'; s.winner = move.scorer; }
      return s;
    }
    if (move.type === 'shoot') s.cur.shot = { x: r4(move.x), angle: Math.round(move.angle * 100) / 100, power: Math.round(move.power * 1000) / 1000 };
    else s.cur.guard = { x: r4(move.x) };
    if (s.cur.shot && s.cur.guard) return resolveKick(s, now);
    return s;
  },

  deadline(state) {
    return state.phase === 'over' ? null : state.deadline;
  },

  onDeadline(state, { rng = () => 0.5, now = 0 } = {}) {
    if (state.phase === 'over' || state.mode === 'live') return state;
    const s = clone(state);
    if (s.phase === 'show') return startKick(s, now);
    // Time ran out on a pick: a plain shot at the middle, or the keeper stays in the middle.
    const r = () => Math.min(Math.max(Number(rng()) || 0, 0), 0.999999);
    const c = s.cur;
    c.auto = [];
    if (!c.shot) { c.shot = { x: 0.5, angle: Math.round((262 + r() * 16) * 100) / 100, power: 0.7 }; c.auto.push(c.shooter); }
    if (!c.guard) { c.guard = { x: 0.5 }; c.auto.push(c.keeper); }
    return resolveKick(s, now);
  },

  result(state) {
    if (state.phase !== 'over') return null;
    const scores = { ...(state.score || {}) };
    if (state.mode === 'shootout') for (const p of state.players) scores[p] = goalsOf(state, p);
    return { winners: state.winner ? [state.winner] : [], draw: !!state.draw, scores };
  },

  removePlayer(state, playerId) {
    if (state.phase === 'over' || !state.players.includes(playerId)) return state;
    const s = clone(state);
    s.left = playerId;
    s.phase = 'over';
    s.winner = other(s, playerId);
    s.deadline = null;
    s.cur = null;
    return s;
  },
};

export default game;
