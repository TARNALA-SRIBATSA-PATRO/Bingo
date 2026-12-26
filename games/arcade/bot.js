// Arcade bots: a controller plays the same deterministic simulation on the same seed as the people
// and submits the same verified checkpoints, paced at real time, so a bot is checked exactly like
// a person. A game supplies `makeController({ def, seed, key, difficulty, policy, opts })` returning
// `{ act(sim) -> [[code, arg], ...] }`, called once per tick. A controller must be able to start
// from any sim (a bot keeps no memory between moves; anything it needs is derived from the sim and
// a hash of (bot, seed, tick)).
import { encodeLog, digest, strHash } from './core.js';
import { cloneSim, tick } from './rules.js';
import { COUNTDOWN_MS } from './rules.js';

export const CHUNK = 90; // ticks per bot checkpoint (1.5 s)

// Plays from `sim` up to tick `to` (or the end). Returns { sim, inputs: [[t, code, arg]] }.
export function autoPlay(def, ctl, sim, to, maxTicks) {
  const s = cloneSim(def, sim);
  const inputs = [];
  while (s.al && s.t < to) {
    const acts = ctl.act(s) || [];
    const t = s.t + 1;
    const buf = acts.slice(0, 4);
    for (const [c, a] of buf) inputs.push([t, c, a | 0]);
    tick(def, s, buf, maxTicks);
  }
  return { sim: s, inputs };
}

// A whole game at once (tests, training, win rates).
export function playGame(def, makeController, seed, difficulty, { botKey = 1, maxTicks = 5 * 3600, policy, opts } = {}) {
  const o = opts || {};
  const ctl = makeController({ def, seed, key: (botKey ^ seed) >>> 0, difficulty, policy, opts: o });
  const out = autoPlay(def, ctl, def.init(seed, o), maxTicks, maxTicks);
  return { sc: out.sim.sc, t: out.sim.t, end: out.sim.e, sim: out.sim, inputs: out.inputs };
}

export function makeCheckpoint(def, from, inputs, sim) {
  return { type: 'cp', from, to: sim.t, in: encodeLog(from, inputs, def.argCodes || ''), s: sim.sc, h: digest(sim) };
}

export function makeArcadeBot(def, makeController, policy) {
  function botMove(view, botId, difficulty) {
    if (!view || view.over || !view.runs) return { move: null, thinkMs: 1000 };
    const run = view.runs[botId];
    if (!run || run.end || run.left || !run.sim || !run.sim.al) return { move: null, thinkMs: 1000 };
    const sim = run.sim;
    const ctl = makeController({ def, seed: view.seed, key: (strHash(String(botId)) ^ view.seed) >>> 0, difficulty, policy, opts: view.opts || {} });
    const to = Math.min(sim.t + CHUNK, view.maxTicks);
    const out = autoPlay(def, ctl, sim, to, view.maxTicks);
    if (out.sim.t <= sim.t) return { move: null, thinkMs: 1000 };
    const move = makeCheckpoint(def, sim.t, out.inputs, out.sim);
    const thinkMs = Math.round(((out.sim.t - sim.t) * 1000) / 60) + (sim.t === 0 ? (view.countdownMs || COUNTDOWN_MS) : 0) + 40;
    return { move, thinkMs };
  }
  return { botMove };
}
