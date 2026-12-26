// Shared helpers for the arcade games (bubbles, match3, snake, pinball, bricks).
//
// The arcade games follow the runner model (games/runner/RESEARCH.md): every player plays the same
// seeded game on their own device at a fixed 60 ticks per second, sends checkpoints with the timed
// inputs, and the server replays them through the same simulation to verify the score. These
// helpers are copied in spirit from games/runner/engine.js (hashes, daily seed, input log) and
// generalised: an input is a letter code with an optional integer argument (an aim angle, a paddle
// position, a cell), and several inputs may land on the same tick.
//
// Determinism: simulations use only + - * / Math.sqrt Math.floor Math.round Math.abs Math.min
// Math.max on doubles (exactly rounded IEEE operations, identical on every JS engine) and the
// polynomial dsin/dcos below. Never Math.sin/cos/atan2/pow inside a simulation: those may differ
// in the last bit between engines and a replay on the server would then not match.

export const TICK_HZ = 60;

// ---- random numbers ------------------------------------------------------------------------------
export function hash32(a, b = 0) {
  let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35)) | 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return h >>> 0;
}
export function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
// mulberry32 with its state kept in an object field (plain JSON): rnd(o) advances o.r.
export function rnd(o) {
  o.r = (o.r + 0x6d2b79f5) | 0;
  let t = Math.imul(o.r ^ (o.r >>> 15), 1 | o.r);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const rndInt = (o, n) => Math.floor(rnd(o) * n);
// A stand-alone generator (bots, level generation).
export function makeRng(seed) { const o = { r: seed | 0 }; return () => rnd(o); }

// Day number in India time (UTC+5:30) for the daily seed.
export function dayIndex(now) { return Math.floor((Number(now) + 19800000) / 86400000); }
export function dailySeed(salt, day) { return hash32(salt, day * 7919 + 17); }

// ---- deterministic trigonometry --------------------------------------------------------------
// Polynomial sine and cosine on [-pi, pi] (error < 1e-9), built from + - * only.
export const PI = 3.141592653589793;
const TWO_PI = 6.283185307179586;
function wrap(x) {
  if (x > PI || x < -PI) x -= TWO_PI * Math.floor((x + PI) / TWO_PI);
  return x;
}
export function dsin(x) {
  x = wrap(x);
  // Reduce to [-pi/2, pi/2].
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const x2 = x * x;
  // Taylor to x^15.
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156 * (1 - x2 / 210)))))));
}
export function dcos(x) { return dsin(x + PI / 2); }

// Stable integer digest of a plain JSON-able value (checkpoints carry it so the replayed state must
// match the client's, not only the score).
export function digest(v) {
  return strHash(JSON.stringify(v));
}

// ---- input log -----------------------------------------------------------------------------------
// An input is [tick, code, arg]: code is one capital letter, arg an integer (0 when the code takes
// none). Encoded as "<ticks since previous input, base 36><CODE>[<arg base 36, optional minus>.]"
// e.g. "1aL3U2S-4f.". The first input's tick is counted from `from`. Several inputs may share a
// tick (a gap of 0), at most MAX_PER_TICK.
export const MAX_LOG_CHARS = 1800;
export const MAX_PER_TICK = 4;
const ENTRY = /([0-9a-z]{1,4})([A-Z])(?:(-?[0-9a-z]{1,6})\.)?/y;

export function encodeLog(from, inputs, argCodes = '') {
  let prev = from;
  let out = '';
  for (const [t, c, a] of inputs) {
    out += (t - prev).toString(36) + c;
    if (argCodes.includes(c)) out += (a | 0).toString(36) + '.';
    prev = t;
  }
  return out;
}

// Strict decode. `codes`: allowed letters; `argCodes`: letters that must carry an argument (and
// only those may). Ticks are non-decreasing within (from, to]. Returns [[t, code, arg]] or null.
export function decodeLog(str, from, to, codes, argCodes = '') {
  if (typeof str !== 'string' || str.length > MAX_LOG_CHARS) return null;
  const out = [];
  let prev = from;
  let same = 0;
  ENTRY.lastIndex = 0;
  let pos = 0;
  while (pos < str.length) {
    ENTRY.lastIndex = pos;
    const m = ENTRY.exec(str);
    if (!m || m.index !== pos) return null;
    pos = ENTRY.lastIndex;
    const dt = parseInt(m[1], 36);
    if (!(dt >= 0) || (out.length === 0 && dt < 1)) return null;
    const c = m[2];
    if (!codes.includes(c)) return null;
    const needArg = argCodes.includes(c);
    if (needArg !== (m[3] !== undefined)) return null;
    let a = 0;
    if (needArg) {
      a = parseInt(m[3], 36);
      if (!Number.isSafeInteger(a)) return null;
    }
    const t = prev + dt;
    if (t > to) return null;
    same = dt === 0 ? same + 1 : 1;
    if (same > MAX_PER_TICK) return null;
    out.push([t, c, a]);
    prev = t;
  }
  return out;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
