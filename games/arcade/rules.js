// Rules module factory for the arcade games (contract: games/README.md; design: games/runner/
// RESEARCH.md and games/arcade/README.md). Every player plays the same seeded game on their own
// device and sends checkpoints:
//
//   { type: 'cp', from, to, in, s, h }
//     from  the tick of the player's last verified state (must match the server's)
//     to    the tick this checkpoint runs to
//     in    the inputs in (from, to], encoded by core.encodeLog
//     s, h  what the client got at `to`: the score, and core.digest of the whole game state
//
// The server replays the inputs from its own verified state and accepts the checkpoint only when
// its own score and state digest match and the game ended exactly where the client says. A
// checkpoint ahead of the real clock is ignored. Only the verified state is ever stored.
//
// A game definition `def` (games/<id>/sim.js) provides:
//   id, salt, codes, argCodes       input letters, and the ones that carry an integer argument
//   options                         its own room options { key: { values, default } }
//   init(seed, opts) -> sim         plain JSON; must have t (tick), al (1 alive / 0 over), e (end
//                                   reason, '' while alive) and sc (score)
//   step(sim, inputs, ev)           one tick: sim.t += 1, applies inputs [[code, arg], ...] (hostile:
//                                   must ignore what does not apply), pushes events to ev when given
//   argOk(code, arg) -> bool        optional range check for arguments
//   rank(sim) -> [a, b]             optional ranking key, higher first (default [sc, 0])
//   clone(sim)                      optional deep copy (default JSON)
import { decodeLog, digest, dayIndex, dailySeed, TICK_HZ, MAX_LOG_CHARS } from './core.js';

export const DURATIONS = [0, 2, 3, 5];          // minutes, 0 = no limit
export const SEEDS = ['random', 'daily'];
export const COUNTDOWN_MS = 3000;
export const GRACE_MS = 8000;                   // after the time limit, for the last checkpoints
export const ENDLESS_MAX_MIN = 30;              // a game without a limit still stops here
export const MAX_SPAN = 3600;                   // ticks in one checkpoint (60 s)
export const SLACK_TICKS = 150;                 // clock allowance (2.5 s)
export const IDLE_MS = 45000;                   // multiplayer: no checkpoint for this long = finished
export const IDLE_SOLO_MS = 15 * 60000;
const TRAIL = 8;

const isInt = (v) => Number.isInteger(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const jsonClone = (v) => JSON.parse(JSON.stringify(v));

export const cloneSim = (def, s) => (def.clone ? def.clone(s) : jsonClone(s));
export const rankOf = (def, s) => (def.rank ? def.rank(s) : [s.sc, 0]);

function pick(options, key, allowed, dflt) {
  const v = options && options[key];
  return allowed.includes(v) ? v : dflt;
}

export function gameOptions(def, options) {
  const out = {
    duration: pick(options, 'duration', DURATIONS, 0),
    seed: pick(options, 'seed', SEEDS, 'random'),
  };
  for (const [k, o] of Object.entries(def.options || {})) out[k] = pick(options, k, o.values, o.default);
  return out;
}

// Runs a copy of `sim` up to tick `to` (or until the game ends) with sorted inputs
// [[tick, code, arg], ...]. Returns { sim, used }.
export function runTo(def, sim, inputs, to, maxTicks, ev = null) {
  const s = cloneSim(def, sim);
  let k = 0;
  const buf = [];
  while (s.al && s.t < to) {
    buf.length = 0;
    while (k < inputs.length && inputs[k][0] === s.t + 1) { buf.push([inputs[k][1], inputs[k][2]]); k += 1; }
    def.step(s, buf, ev);
    if (s.al && s.t >= maxTicks) { s.al = 0; s.e = 'time'; }
  }
  return { sim: s, used: k };
}

// One tick on a live sim, in place (client loop, bots). Same end-of-time rule as runTo.
export function tick(def, s, buf, maxTicks, ev = null) {
  def.step(s, buf, ev);
  if (s.al && s.t >= maxTicks) { s.al = 0; s.e = 'time'; }
}

export function makeArcadeRules(def) {
  const memo = new WeakMap();
  const cmp = (x, y) => { const a = rankOf(def, x); const b = rankOf(def, y); return b[0] - a[0] || b[1] - a[1]; };

  function check(state, playerId, move) {
    if (state.over) return { err: 'game-over' };
    if (typeof playerId !== 'string' || !state.runs || !own(state.runs, playerId)) return { err: 'not-in-game' };
    if (!move || typeof move !== 'object' || Array.isArray(move)) return { err: 'bad-move' };
    const run = state.runs[playerId];
    if (run.left || run.end) return { err: 'run-over' };
    if (move.type !== 'cp' || Object.keys(move).length !== 6) return { err: 'bad-move' };
    const { from, to, s, h } = move;
    if (!isInt(from) || !isInt(to) || !isInt(s) || !isInt(h)) return { err: 'bad-move' };
    if (typeof move.in !== 'string' || move.in.length > MAX_LOG_CHARS) return { err: 'bad-move' };
    if (from !== run.sim.t) return { err: 'stale-checkpoint' };
    if (to <= from || to - from > MAX_SPAN || to > state.maxTicks) return { err: 'bad-move' };
    const inputs = decodeLog(move.in, from, to, def.codes, def.argCodes || '');
    if (!inputs) return { err: 'bad-move' };
    if (def.argOk && inputs.some(([, c, a]) => !def.argOk(c, a))) return { err: 'bad-move' };
    const cached = memo.get(move);
    if (cached && cached.sim0 === run.sim) return cached;
    const out = runTo(def, run.sim, inputs, to, state.maxTicks);
    let res;
    if (out.used !== inputs.length || out.sim.t !== to || out.sim.sc !== s || digest(out.sim) !== h) res = { err: 'run-mismatch' };
    else res = { err: null, sim: out.sim };
    res.sim0 = run.sim;
    memo.set(move, res);
    return res;
  }

  function ranking(state) {
    return state.players.slice().sort((a, b) => cmp(state.runs[a].sim, state.runs[b].sim));
  }

  function finish(state, reason) {
    const runs = {};
    for (const id of state.players) {
      const r = state.runs[id];
      runs[id] = r.end ? r : { ...r, end: reason === 'time' ? 'time' : 'stopped' };
    }
    const next = { ...state, runs };
    let winners;
    if (state.players.length === 1) winners = state.players.slice();
    else {
      const order = ranking(next);
      const top = next.runs[order[0]].sim;
      winners = order.filter((id) => cmp(next.runs[id].sim, top) === 0);
    }
    return { ...next, over: true, reason, winners };
  }

  // Ends the race when nobody is playing, or (multiplayer) when the last player still going is
  // already ahead of everyone else (scores never go down).
  function settle(state) {
    if (state.over) return state;
    const live = state.players.filter((id) => !state.runs[id].end);
    if (!live.length) return finish(state, 'done');
    if (state.players.length > 1 && live.length === 1 && !def.noClinch) {
      const me = state.runs[live[0]].sim;
      if (state.players.every((id) => id === live[0] || cmp(me, state.runs[id].sim) < 0)) return finish(state, 'clinched');
    }
    return state;
  }

  const endAt = (state) => (state.endsAt ? state.endsAt + GRACE_MS : state.runAt + state.maxTicks * 1000 / TICK_HZ + GRACE_MS);
  const opts = {
    duration: { values: DURATIONS, default: 0 },
    seed: { values: SEEDS, default: 'random' },
  };
  for (const [k, o] of Object.entries(def.options || {})) opts[k] = { values: o.values.slice(), default: o.default };

  return {
    id: def.id,
    minPlayers: 1,
    maxPlayers: 4,
    options: opts,

    setup({ players, options, rng, now }) {
      const o = gameOptions(def, options);
      const t0 = Number.isFinite(now) ? now : 0;
      const day = o.seed === 'daily' ? dayIndex(t0) : null;
      const seed = o.seed === 'daily' ? dailySeed(def.salt, day) : (Math.floor(rng() * 4294967296) >>> 0);
      const runAt = t0 + COUNTDOWN_MS;
      const sim = def.init(seed, o);
      const runs = {};
      for (const id of players) runs[id] = { sim: cloneSim(def, sim), trail: [[0, 0]], at: runAt, left: false, end: null };
      return {
        players: players.slice(),
        opts: o,
        seed,
        day,
        startedAt: t0,
        runAt,
        endsAt: o.duration ? runAt + o.duration * 60000 : null,
        maxTicks: (o.duration || ENDLESS_MAX_MIN) * 60 * TICK_HZ,
        runs,
        over: false,
        reason: null,
        winners: [],
      };
    },

    view(state, playerId) {
      const runs = {};
      for (const id of state.players) {
        const r = state.runs[id];
        runs[id] = { sim: cloneSim(def, r.sim), trail: r.trail.map((p) => p.slice()), left: r.left, end: r.end, sc: r.sim.sc };
      }
      return {
        game: def.id,
        players: state.players.slice(),
        me: state.players.includes(playerId) ? playerId : null,
        opts: { ...state.opts },
        seed: state.seed,
        day: state.day,
        startedAt: state.startedAt,
        runAt: state.runAt,
        endsAt: state.endsAt,
        maxTicks: state.maxTicks,
        countdownMs: COUNTDOWN_MS,
        runs,
        over: state.over,
        reason: state.reason,
        winners: state.winners.slice(),
      };
    },

    actors(state) {
      if (state.over) return [];
      return state.players.filter((id) => !state.runs[id].end && !state.runs[id].left);
    },

    validate(state, playerId, move) {
      return check(state, playerId, move).err;
    },

    apply(state, playerId, move, ctx) {
      const res = check(state, playerId, move);
      if (res.err) return state;
      const now = ctx && Number.isFinite(ctx.now) ? ctx.now : null;
      // Never ahead of the real clock (a game played faster than real time is ignored).
      if (now !== null) {
        const allowed = Math.floor(((now - state.runAt) * TICK_HZ) / 1000) + SLACK_TICKS;
        if (move.to > allowed) return state;
      }
      const run = state.runs[playerId];
      const sim = res.sim;
      const trail = run.trail.concat([[sim.t, sim.sc]]).slice(-TRAIL);
      const nr = { ...run, sim, trail, at: now !== null ? now : run.at, end: sim.al ? null : (sim.e || 'over') };
      return settle({ ...state, runs: { ...state.runs, [playerId]: nr } });
    },

    deadline(state) {
      if (state.over) return null;
      let d = endAt(state);
      const idle = state.players.length > 1 ? IDLE_MS : IDLE_SOLO_MS;
      for (const id of state.players) {
        const r = state.runs[id];
        if (!r.end && !r.left) d = Math.min(d, r.at + idle);
      }
      return d;
    },

    onDeadline(state, ctx) {
      if (state.over) return state;
      const now = ctx && Number.isFinite(ctx.now) ? ctx.now : null;
      if (now === null) return state;
      if (now >= endAt(state)) return finish(state, 'time');
      const idle = state.players.length > 1 ? IDLE_MS : IDLE_SOLO_MS;
      let runs = null;
      for (const id of state.players) {
        const r = state.runs[id];
        if (!r.end && !r.left && now >= r.at + idle) {
          runs = runs || { ...state.runs };
          runs[id] = { ...r, end: 'idle' };
        }
      }
      return runs ? settle({ ...state, runs }) : state;
    },

    result(state) {
      if (!state.over) return null;
      const scores = {};
      for (const id of state.players) scores[id] = state.runs[id].sim.sc;
      return { winners: state.winners.slice(), draw: state.winners.length !== 1, scores };
    },

    // Leaving keeps the verified score in the results.
    removePlayer(state, playerId) {
      if (state.over || !state.runs || !own(state.runs, playerId) || state.runs[playerId].left) return state;
      const r = state.runs[playerId];
      return settle({ ...state, runs: { ...state.runs, [playerId]: { ...r, left: true, end: r.end || 'left' } } });
    },
  };
}
