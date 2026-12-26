// Rules module factory for runner games (see games/README.md for the contract, RESEARCH.md for the
// design). Every player runs the same seeded track on their own device and sends checkpoints:
//
//   { type: 'cp', from, to, in, d, c }
//     from  the tick of the player's last verified state (must match the server's)
//     to    the tick this checkpoint runs to
//     in    the inputs in (from, to], encoded by engine.encodeInputs
//     d, c  what the client got: distance in metres and coins at `to`
//
//   { type: 'kit', lv: [magnet, double, ride, kite, chappal] }   solo only, before the first tick:
//     power-up upgrade levels 1..6 (longer power-ups). Races always use level 1 for everyone.
//   { type: 'revive' } / { type: 'end' }   solo only, within REVIVE_MS of a crash: one revive per
//     run (the client pays for it with tokens it earned), or give up straight away.
//   { type: 'revive', pay: 'diamond' }   solo only: Save me, up to 3 times a run at 1, 2 and 4
//     diamonds (engine.continueCost); the server keeps the count, so the cost cannot be skipped.
//
// The server replays the inputs from its own verified state and accepts the checkpoint only when
// its own distance and coins match and the run ended exactly where the client says. A checkpoint
// that would be ahead of the real clock is ignored. Only the verified state is ever stored.
import {
  getTrack, initSim, runTo, decodeInputs, metres, dayIndex, dailySeed, TICK_HZ, MAX_LOG_CHARS,
  revive, MAX_REVIVES, MAX_LEVEL, UPGRADE_KINDS, ENDS_REVIVABLE, continueCost,
} from './engine.js';

export const DURATIONS = [0, 2, 3, 5];          // minutes, 0 = no limit
export const TRACKS = ['random', 'daily'];
export const COUNTDOWN_MS = 3000;
export const GRACE_MS = 8000;                   // after the time limit, for the last checkpoints
export const ENDLESS_MAX_MIN = 30;              // a run without a limit still stops here
export const MAX_SPAN = 3600;                   // ticks in one checkpoint (60 s)
export const SLACK_TICKS = 150;                 // clock allowance (2.5 s)
export const IDLE_MS = 45000;                   // multiplayer: no checkpoint for this long = finished
export const IDLE_SOLO_MS = 15 * 60000;
export const REVIVE_MS = 9000;                  // solo: time to choose revive after a crash
const TRAIL = 8;

const isInt = (v) => Number.isInteger(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function pick(options, key, allowed, dflt) {
  const v = options && options[key];
  return allowed.includes(v) ? v : dflt;
}

export function makeRunnerRules(cfg) {
  // validate() and apply() get the same move object from the engine: remember the replay so it is
  // done once.
  const memo = new WeakMap();

  function check(state, playerId, move) {
    if (state.over) return { err: 'game-over' };
    if (typeof playerId !== 'string' || !state.runs || !own(state.runs, playerId)) return { err: 'not-in-game' };
    if (!move || typeof move !== 'object' || Array.isArray(move)) return { err: 'bad-move' };
    const run = state.runs[playerId];
    if (run.left || run.end) return { err: 'run-over' };
    const keys = Object.keys(move);
    const solo = state.players.length === 1;
    if (move.type === 'kit') {
      if (!solo) return { err: 'solo-only' };
      if (keys.length !== 2 || !Array.isArray(move.lv) || move.lv.length !== UPGRADE_KINDS.length) return { err: 'bad-move' };
      if (!move.lv.every((v) => isInt(v) && v >= 1 && v <= MAX_LEVEL)) return { err: 'bad-move' };
      if (run.sim.t !== 0 || run.kit) return { err: 'too-late' };
      return { err: null, sim: initSim(move.lv), kit: true };
    }
    if (move.type === 'revive' || move.type === 'end') {
      const pay = move.type === 'revive' && keys.length === 2 && move.pay === 'diamond' ? 'diamond' : 'token';
      if (!solo || keys.length !== (pay === 'diamond' ? 2 : 1)) return { err: 'bad-move' };
      if (!run.down) return { err: 'not-down' };
      if (move.type === 'end') return { err: null, sim: run.sim, giveUp: true };
      if (pay === 'token' ? run.sim.rv >= MAX_REVIVES : !cfg.diamonds || continueCost(run.sim) === null) return { err: 'no-revive' };
      const sim = { ...run.sim };
      if (!revive(sim, getTrack(cfg, state.seed), cfg, pay)) return { err: 'no-revive' };
      return { err: null, sim, revived: true };
    }
    if (run.down) return { err: 'run-over' };
    if (move.type !== 'cp' || keys.length !== 6) return { err: 'bad-move' };
    const { from, to, d, c } = move;
    if (!isInt(from) || !isInt(to) || !isInt(d) || !isInt(c)) return { err: 'bad-move' };
    if (typeof move.in !== 'string' || move.in.length > MAX_LOG_CHARS) return { err: 'bad-move' };
    if (from !== run.sim.t) return { err: 'stale-checkpoint' };
    if (to <= from || to - from > MAX_SPAN || to > state.maxTicks) return { err: 'bad-move' };
    const inputs = decodeInputs(move.in, from, to);
    if (!inputs) return { err: 'bad-move' };
    const cached = memo.get(move);
    if (cached && cached.sim0 === run.sim) return cached;
    const tr = getTrack(cfg, state.seed);
    const out = runTo(cfg, tr, run.sim, inputs, to, state.maxTicks);
    let res;
    if (out.used !== inputs.length || out.sim.t !== to || metres(out.sim.z) !== d || out.sim.c !== c) res = { err: 'run-mismatch' };
    else res = { err: null, sim: out.sim };
    res.sim0 = run.sim;
    memo.set(move, res);
    return res;
  }

  function ranking(state) {
    return state.players.slice().sort((a, b) => {
      const x = state.runs[a].sim;
      const y = state.runs[b].sim;
      return y.z - x.z || y.c - x.c;
    });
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
      winners = order.filter((id) => next.runs[id].sim.z === top.z && next.runs[id].sim.c === top.c);
    }
    return { ...next, over: true, reason, winners };
  }

  // Ends the race when nobody is running, or (multiplayer) when the last runner has passed everyone.
  function settle(state) {
    if (state.over) return state;
    const live = state.players.filter((id) => !state.runs[id].end);
    if (!live.length) return finish(state, 'done');
    if (state.players.length > 1 && live.length === 1) {
      const z = state.runs[live[0]].sim.z;
      if (state.players.every((id) => id === live[0] || state.runs[id].sim.z < z)) return finish(state, 'clinched');
    }
    return state;
  }

  const endAt = (state) => (state.endsAt ? state.endsAt + GRACE_MS : state.runAt + state.maxTicks * 1000 / TICK_HZ + GRACE_MS);

  return {
    id: cfg.id,
    minPlayers: 1,
    maxPlayers: 4,
    options: {
      duration: { values: DURATIONS, default: 0 },
      track: { values: TRACKS, default: 'random' },
    },

    setup({ players, options, rng, now }) {
      const duration = pick(options, 'duration', DURATIONS, 0);
      const track = pick(options, 'track', TRACKS, 'random');
      const t0 = Number.isFinite(now) ? now : 0;
      const day = track === 'daily' ? dayIndex(t0) : null;
      const seed = track === 'daily' ? dailySeed(cfg, day) : (Math.floor(rng() * 4294967296) >>> 0);
      const runAt = t0 + COUNTDOWN_MS;
      const runs = {};
      for (const id of players) runs[id] = { sim: initSim(), trail: [[0, 0]], at: runAt, left: false, end: null };
      return {
        players: players.slice(),
        opts: { duration, track },
        seed,
        day,
        startedAt: t0,
        runAt,
        endsAt: duration ? runAt + duration * 60000 : null,
        maxTicks: (duration || ENDLESS_MAX_MIN) * 60 * TICK_HZ,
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
        runs[id] = { sim: { ...r.sim }, trail: r.trail.map((p) => p.slice()), left: r.left, end: r.end, down: Boolean(r.down), m: metres(r.sim.z) };
      }
      return {
        game: cfg.id,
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
        reviveMs: REVIVE_MS,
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
      // Never ahead of the real clock (a run played faster than real time is ignored).
      if (now !== null) {
        const allowed = Math.floor(((now - state.runAt) * TICK_HZ) / 1000) + SLACK_TICKS;
        if (move.to > allowed) return state;
      }
      const run = state.runs[playerId];
      const sim = res.sim;
      if (res.kit) return { ...state, runs: { ...state.runs, [playerId]: { ...run, sim, kit: true } } };
      if (res.giveUp || res.revived) {
        const nr = { ...run, sim, down: false, at: now !== null ? now : run.at, end: res.giveUp ? (sim.e || 'crash') : null };
        return settle({ ...state, runs: { ...state.runs, [playerId]: nr } });
      }
      // Solo with a revive left: the run waits a moment for the player to choose.
      const canRevive = state.players.length === 1 && !sim.al && ENDS_REVIVABLE.includes(sim.e) && (sim.rv < MAX_REVIVES || (cfg.diamonds && continueCost(sim) !== null)) && sim.t < state.maxTicks;
      const trail = run.trail.concat([[sim.t, sim.z]]).slice(-TRAIL);
      const nr = { ...run, sim, trail, at: now !== null ? now : run.at, down: canRevive, end: sim.al || canRevive ? null : (sim.e || 'crash') };
      return settle({ ...state, runs: { ...state.runs, [playerId]: nr } });
    },

    deadline(state) {
      if (state.over) return null;
      let d = endAt(state);
      const idle = state.players.length > 1 ? IDLE_MS : IDLE_SOLO_MS;
      for (const id of state.players) {
        const r = state.runs[id];
        if (!r.end && !r.left) d = Math.min(d, r.at + (r.down ? REVIVE_MS : idle));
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
        if (!r.end && !r.left && r.down && now >= r.at + REVIVE_MS) {
          runs = runs || { ...state.runs };
          runs[id] = { ...r, down: false, end: r.sim.e || 'crash' };
        } else if (!r.end && !r.left && now >= r.at + idle) {
          runs = runs || { ...state.runs };
          runs[id] = { ...r, end: 'idle' };
        }
      }
      return runs ? settle({ ...state, runs }) : state;
    },

    result(state) {
      if (!state.over) return null;
      const scores = {};
      for (const id of state.players) scores[id] = metres(state.runs[id].sim.z);
      return { winners: state.winners.slice(), draw: state.winners.length !== 1, scores };
    },

    // Leaving keeps the verified distance in the results.
    removePlayer(state, playerId) {
      if (state.over || !state.runs || !own(state.runs, playerId) || state.runs[playerId].left) return state;
      const r = state.runs[playerId];
      const next = { ...state, runs: { ...state.runs, [playerId]: { ...r, left: true, end: r.end || 'left' } } };
      return settle(next);
    },
  };
}
