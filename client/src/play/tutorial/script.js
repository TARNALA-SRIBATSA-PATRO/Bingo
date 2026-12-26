// Tutorial scripts: the pure part (no React, no DOM), shared by the player and by
// client/test/tutorials.test.mjs. A script (client/src/games/<id>/tutorial.js) is replayed through
// the game's real rules module, so the demo always matches the real game. See README.md.

export const LANGS = ['en', 'hi'];

// Default timing inside a step (ms at 1x): when the first move lands, the gap between further
// moves, and how long the finger shows before a tap.
export const FIRST_MOVE_AT = 1400;
export const MOVE_GAP = 1100;
export const FINGER_LEAD = 900;

// rng value that makes a six-sided die (1 + floor(r * 6)) show `n`. For scripts: rng: [die(6)].
export const die = (n) => (Math.min(6, Math.max(1, Math.round(n))) - 1) / 6 + 1 / 12;
// rng value that picks index `i` of `n` choices with floor(r * n).
export const pick = (i, n) => (i + 0.5) / n;

// Deterministic rng (mulberry32), so a script plays the same every time.
export function seededRng(seed = 1) {
  let a = (Number(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const text = (v, lang) => (v && typeof v === 'object' ? v[lang] || v.en || '' : typeof v === 'string' ? v : '');
export { text as pickText };

// Step and move times, chapter starts and the total length (all ms at 1x).
export function timeline(script) {
  const steps = [];
  const chapters = [];
  let t = 0;
  let chapter = null;
  (script.steps || []).forEach((s, i) => {
    const ms = Math.max(500, Number(s.ms) || 4000);
    if (s.chapter && s.chapter !== chapter) {
      chapter = s.chapter;
      const def = (script.chapters || []).find((c) => c.id === chapter);
      chapters.push({ id: chapter, title: def ? def.title : { en: chapter, hi: chapter }, step: i, start: t });
    }
    const moves = (s.moves || []).map((m, k) => ({
      ...m,
      at: Math.min(ms - 200, Number.isFinite(m.at) ? m.at : FIRST_MOVE_AT + k * MOVE_GAP),
    }));
    steps.push({ index: i, start: t, ms, end: t + ms, chapter, moves, step: s });
    t += ms;
  });
  return { steps, chapters, total: t };
}

// Step index at a time (ms); the last step for times past the end.
export function stepAtTime(tl, ms) {
  for (const s of tl.steps) if (ms < s.end) return s.index;
  return Math.max(0, tl.steps.length - 1);
}

// The `me` seat: a player id, or a function of the first state (e.g. chess: whoever is white).
export function resolveMe(script, state) {
  if (typeof script.me === 'function') return script.me(state);
  return script.me || script.players?.[0]?.id || null;
}

// Replays the script through the rules up to (step, number of moves of that step already played).
// Returns { state, me, error } — error is a short message naming the step and move that failed.
// `now` is passed to setup/apply/onDeadline; the player passes Date.now() so turn timers and
// clocks on the board look live, the tests pass 0.
export function replay(script, rules, { step = Infinity, moves = Infinity, now = 0 } = {}) {
  const rng = seededRng(script.seed);
  const players = (script.players || []).map((p) => p.id);
  // script.setupRng: raw rng values used first by setup (e.g. chess: who plays white).
  let queue = Array.isArray(script.setupRng) ? script.setupRng.slice() : [];
  const ctxRng = () => (queue.length ? queue.shift() : rng());
  const ctx = () => ({ rng: ctxRng, now });
  let state;
  try {
    state = rules.setup({ players, options: script.options || {}, rng: ctxRng, now });
  } catch (err) {
    return { state: null, me: null, error: `setup: ${err?.message || err}` };
  }
  queue = [];
  const me = resolveMe(script, state);
  const list = script.steps || [];
  const last = Math.min(step, list.length - 1);
  for (let i = 0; i <= last; i++) {
    const s = list[i];
    if (s.reset) {
      try { state = rules.setup({ players, options: script.options || {}, rng: ctxRng, now }); } catch (err) {
        return { state, me, error: `step ${i} reset: ${err?.message || err}` };
      }
    }
    const ms = s.moves || [];
    const n = i === last ? Math.min(moves, ms.length) : ms.length;
    for (let k = 0; k < n; k++) {
      const m = ms[k];
      queue = Array.isArray(m.rng) ? m.rng.slice() : [];
      try {
        if (m.tick) {
          if (typeof rules.onDeadline !== 'function') throw new Error('rules have no onDeadline');
          state = rules.onDeadline(state, ctx());
        } else {
          const by = m.by !== undefined ? m.by : (rules.actors(state) || [])[0];
          const err = rules.validate(state, by, m.move);
          if (err) throw new Error(`refused (${err}) for ${by}: ${JSON.stringify(m.move)}`);
          state = rules.apply(state, by, m.move, ctx());
        }
      } catch (err) {
        return { state, me, error: `step ${i} move ${k}: ${err?.message || err}` };
      }
      queue = [];
    }
  }
  return { state, me, error: null };
}

// Everything the board needs for one moment of the demo.
export function frameFor(script, rules, at, now = 0) {
  const r = replay(script, rules, { step: at.step, moves: at.moves, now });
  if (!r.state) return { ...r, view: null };
  let view = null, actors = [], result = null, deadline = null;
  try {
    view = rules.view(r.state, r.me);
    actors = rules.actors(r.state) || [];
    result = rules.result(r.state);
    deadline = typeof rules.deadline === 'function' ? rules.deadline(r.state) : null;
  } catch (err) {
    return { ...r, view: null, error: r.error || `view: ${err?.message || err}` };
  }
  return { ...r, view, actors, result, deadline };
}

// Static checks a script must pass (used by the test and, in dev, by the player). Returns a list of
// problems; empty means fine.
export function lintScript(script, rules) {
  const out = [];
  if (!script || typeof script !== 'object') return ['script is not an object'];
  if (!Array.isArray(script.players) || script.players.length < (rules?.minPlayers || 1)) out.push('players: too few for the rules');
  for (const p of script.players || []) {
    if (!p.id || typeof p.id !== 'string') out.push('players: every player needs a string id');
    for (const l of LANGS) if (!text(p.name, l)) out.push(`players.${p.id}: name.${l} missing`);
  }
  if (!Array.isArray(script.steps) || !script.steps.length) out.push('steps: empty');
  const chapterIds = new Set((script.chapters || []).map((c) => c.id));
  for (const c of script.chapters || []) for (const l of LANGS) if (!text(c.title, l)) out.push(`chapter ${c.id}: title.${l} missing`);
  (script.steps || []).forEach((s, i) => {
    for (const l of LANGS) {
      const c = s.caption && s.caption[l];
      if (typeof c !== 'string' || !c.trim()) out.push(`step ${i}: caption.${l} missing`);
      else {
        if (c.includes('!')) out.push(`step ${i}: caption.${l} has an exclamation mark`);
        if (/\p{Extended_Pictographic}/u.test(c)) out.push(`step ${i}: caption.${l} has an emoji`);
        if (c.length > 160) out.push(`step ${i}: caption.${l} longer than 160 characters`);
      }
    }
    if (l1(s.caption?.hi) && !/[\u0900-\u097F]/.test(s.caption.hi)) out.push(`step ${i}: caption.hi is not in Devanagari`);
    if (s.chapter && !chapterIds.has(s.chapter)) out.push(`step ${i}: unknown chapter ${s.chapter}`);
    if (!(Number(s.ms) >= 1500)) out.push(`step ${i}: ms must be at least 1500`);
    (s.moves || []).forEach((m, k) => {
      if (!m.tick && (m.move === undefined || m.move === null)) out.push(`step ${i} move ${k}: no move`);
      if (Number.isFinite(m.at) && m.at >= s.ms) out.push(`step ${i} move ${k}: at is past the end of the step`);
    });
  });
  if (!(script.chapters || []).length) out.push('chapters: none');
  return out;
}
const l1 = (s) => typeof s === 'string' && s.length > 0;
