// Runner bots: a look-ahead planner that runs the same deterministic simulation on the same track as
// the players and submits the same verified checkpoints, paced at real time.
//
// Difficulty is a reaction model. For every obstacle row a bot may misread the row (it does nothing
// about it) with a chance that grows with speed, and its jump/slide/turn timing has jitter. Both
// come from a hash of (bot, track, row), so a bot needs no memory between moves and the same bot on
// the same track always runs the same way. The hard level's timing and coin preference are tuned by
// tools/train-runner.mjs (policy.json).
import {
  getTrack, initSim, step, runTo, encodeInputs, metres, speedAt, speedOf, hash32, strHash,
  ACT, POSE, PD, JUMP_CLEAR, SLIDE_T, ITEM, LANES, RIDE_FULL,
} from './engine.js';
import { COUNTDOWN_MS } from './rules.js';

export const CHUNK = 90; // ticks per bot checkpoint (1.5 s)
export const DEFAULT_POLICY = { jumpLead: 7, slideLead: 6, look: 40, coinW: 0.3 };

export const SKILL = {
  easy: { err: 0.02, jitter: 4, look: 22 },
  medium: { err: 0.008, jitter: 2, look: 30 },
  hard: { err: 0.0025, jitter: 1, look: 0 }, // look 0: use the policy's
  perfect: { err: 0, jitter: 0, look: 0 },
};

const INF = 1e9;

function rowRoll(key, j, salt) { return hash32(key, j * 4 + salt) / 4294967296; }

// Kind of the cell, or null.
const kindAt = (cfg, row, l) => (row.c[l] ? cfg.kinds[row.c[l] - 1] : null);

// Passed by jumping: jump and slip kinds, and blocks marked hop (a resting cow, a parked cycle).
const jumpable = (k) => k.act === 'jump' || k.act === 'slip' || (k.act === 'block' && k.hop);
const solid = (k) => (k.act === 'block' && !k.hop) || k.act === 'fall';

function cellCost(cfg, row, l) {
  const k = kindAt(cfg, row, l);
  if (!k) return 0;
  if (solid(k)) return INF;
  return k.act === 'block' ? 1.2 : 1;
}

// Coins between z0 and z1 per lane (index into items from `pi`).
function coinsBetween(tr, pi, z0, z1, out) {
  out[0] = 0; out[1] = 0; out[2] = 0;
  const items = tr.items;
  for (let i = pi; i < items.length && items[i].z <= z1; i++) {
    const it = items[i];
    if (it.z < z0) continue;
    out[it.l] += it.k === ITEM.BONUS ? 3 : it.k >= ITEM.MAGNET ? 4 : 1;
  }
  return out;
}

// Is lane `l` safe to be in for the next `ticks` ticks given the current pose?
function laneSafe(cfg, tr, s, l, v, ticks) {
  const rows = tr.rows;
  const zf = s.z + v * ticks;
  for (let j = s.ri; j < rows.length && rows[j].z < zf; j++) {
    const row = rows[j];
    const k = kindAt(cfg, row, l);
    if (!k) continue;
    if (s.z - PD >= row.z + row.dd[l]) continue;
    if (solid(k)) return false;
    // Currently clearing it in the right pose is fine.
    if (jumpable(k) && !(s.a === POSE.JUMP && s.at + ticks <= JUMP_CLEAR[1])) return false;
    if (k.act === 'slide' && !(s.a === POSE.SLIDE && s.at + ticks < SLIDE_T)) return false;
  }
  return true;
}

// The action for the next tick (-1 = none). `ctx` = { cfg, tr, key, skill, pol, coins: [0,0,0] }.
export function plan(ctx, s) {
  const { cfg, tr, key, skill, pol } = ctx;
  const v = speedOf(cfg, s);
  const rows = tr.rows;
  // Bends: swipe the turn's way somewhere inside the zone.
  if (cfg.gen.turns && !s.tk) {
    const T = tr.turns[s.ti];
    if (T && s.z < T.z && T.z - s.z <= T.zone) {
      const miss = rowRoll(key, T.row, 1) < skill.err * 1.5 * (speedAt(cfg, T.z) / cfg.v0) ** 2;
      if (!miss) {
        const frac = 0.55 + (rowRoll(key, T.row, 2) - 0.5) * 0.1 * skill.jitter;
        if (T.z - s.z <= T.zone * Math.max(0.08, Math.min(0.95, frac))) return T.dir < 0 ? ACT.L : ACT.R;
      }
    }
  }
  // Rows ahead that we have not reached yet.
  let j0 = s.ri;
  while (j0 < rows.length && rows[j0].z <= s.z + v) j0++;
  const ahead = [];
  for (let j = j0; j < rows.length && ahead.length < 3; j++) if (!rows[j].turn) ahead.push(j);
  if (!ahead.length) return -1;
  // A full ride meter: double tap when nothing needs doing for a moment.
  if (cfg.ride && !s.rd && s.rm >= RIDE_FULL && rows[ahead[0]].z - s.z > v * 20 && s.a === POSE.RUN) return ACT.C;
  const look = (skill.look || pol.look) * v;
  const errAt = (j) => rowRoll(key, j, 1) < skill.err * (speedAt(cfg, rows[j].z) / cfg.v0) ** 2;
  // Lane plan over the next rows (a misread row looks clear).
  const cost = (j, l) => (errAt(j) ? 0 : cellCost(cfg, rows[j], l));
  const R1 = rows[ahead[0]];
  let target = s.l;
  if (R1.z - s.z <= look) {
    const coins = coinsBetween(tr, s.pi, s.z, R1.z + R1.md, ctx.coins);
    let best = INF * 4;
    for (let l1 = 0; l1 < LANES; l1++) {
      let c1 = cost(ahead[0], l1) + Math.abs(l1 - s.l) * 0.4 - coins[l1] * pol.coinW;
      if (c1 >= INF) continue;
      let rest = 0;
      if (ahead.length > 1) {
        let b2 = INF;
        for (let l2 = Math.max(0, l1 - 1); l2 <= Math.min(LANES - 1, l1 + 1); l2++) {
          let c2 = cost(ahead[1], l2) + Math.abs(l2 - l1) * 0.4;
          if (ahead.length > 2 && c2 < INF) {
            let b3 = INF;
            for (let l3 = Math.max(0, l2 - 1); l3 <= Math.min(LANES - 1, l2 + 1); l3++) b3 = Math.min(b3, cost(ahead[2], l3) + Math.abs(l3 - l2) * 0.4);
            c2 += b3 >= INF ? 50 : b3 * 0.5;
          }
          b2 = Math.min(b2, c2);
        }
        rest = b2 >= INF ? 100 : b2 * 0.7;
      }
      c1 += rest;
      if (c1 < best - 1e-9 || (Math.abs(c1 - best) < 1e-9 && Math.abs(l1 - s.l) < Math.abs(target - s.l))) { best = c1; target = l1; }
    }
  }
  if (target !== s.l) {
    const nl = s.l + (target > s.l ? 1 : -1);
    if (laneSafe(cfg, tr, s, nl, v, 3)) return target > s.l ? ACT.R : ACT.L;
  }
  // Jump or slide for the next row in our lane.
  const j = ahead[0];
  if (errAt(j)) return -1;
  const kind = kindAt(cfg, R1, s.l);
  if (!kind || solid(kind)) return -1;
  const k = Math.floor((R1.z - s.z) / v) + 1; // ticks until we touch it
  const ov = Math.floor((R1.dd[s.l] + PD) / v) + 2;
  const jit = Math.round((rowRoll(key, j, 2) - 0.5) * 2 * skill.jitter);
  if (jumpable(kind)) {
    const lead = Math.max(JUMP_CLEAR[0], Math.min(JUMP_CLEAR[1] - ov, pol.jumpLead)) + jit;
    if (s.a === POSE.JUMP && s.at + k >= JUMP_CLEAR[0] && s.at + k + ov <= JUMP_CLEAR[1]) return -1;
    if (k <= lead) return ACT.U;
  } else if (kind.act === 'slide') {
    const lead = Math.max(2, Math.min(SLIDE_T - ov - 1, pol.slideLead)) + jit;
    if (s.a === POSE.SLIDE && s.at + k >= 2 && s.at + k + ov < SLIDE_T) return -1;
    if (k <= lead) return ACT.D;
  }
  return -1;
}

export function makeContext(cfg, seed, botKey, difficulty, policy) {
  const skill = SKILL[difficulty] || SKILL.medium;
  return { cfg, tr: getTrack(cfg, seed), key: (botKey ^ seed) >>> 0, skill, pol: { ...DEFAULT_POLICY, ...(policy || {}) }, coins: [0, 0, 0] };
}

// Plays from `sim` up to tick `to` (or the end of the run). Returns { sim, inputs }.
export function autoRun(ctx, sim, to, maxTicks) {
  const s = { ...sim };
  const inputs = [];
  while (s.al && s.t < to) {
    const a = plan(ctx, s);
    if (a >= 0) inputs.push([s.t + 1, a]);
    step(s, ctx.tr, ctx.cfg, a);
    if (s.al && s.t >= maxTicks) { s.al = 0; s.e = 'time'; }
  }
  return { sim: s, inputs };
}

// A whole run at once (tests, training, win rates).
export function playRun(cfg, seed, difficulty, { botKey = 1, maxTicks = 30 * 3600, policy } = {}) {
  const ctx = makeContext(cfg, seed, botKey, difficulty, policy);
  const out = autoRun(ctx, initSim(), maxTicks, maxTicks);
  return { m: metres(out.sim.z), c: out.sim.c, t: out.sim.t, end: out.sim.e, sim: out.sim, inputs: out.inputs };
}

export function makeRunnerBot(cfg, policy) {
  function botMove(view, botId, difficulty) {
    if (!view || view.over || !view.runs) return { move: null, thinkMs: 1000 };
    const run = view.runs[botId];
    if (!run || run.end || run.left || !run.sim || !run.sim.al) return { move: null, thinkMs: 1000 };
    const sim = run.sim;
    const ctx = makeContext(cfg, view.seed, strHash(String(botId)), difficulty, policy);
    const to = Math.min(sim.t + CHUNK, view.maxTicks);
    const out = autoRun(ctx, sim, to, view.maxTicks);
    const s = out.sim;
    if (s.t <= sim.t) return { move: null, thinkMs: 1000 };
    const move = { type: 'cp', from: sim.t, to: s.t, in: encodeInputs(sim.t, out.inputs), d: metres(s.z), c: s.c };
    const thinkMs = Math.round(((s.t - sim.t) * 1000) / 60) + (sim.t === 0 ? (view.countdownMs || COUNTDOWN_MS) : 0) + 40;
    return { move, thinkMs };
  }
  return { botMove };
}

// Re-export for convenience (tests use runTo to check a bot's log replays).
export { runTo };
