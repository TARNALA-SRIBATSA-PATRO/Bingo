// Shared by spectatorViews.test.mjs: plays each game a little with its own bots and compares what a
// spectator (view(state, null)) sees with what the seated players see.
import { loadGames } from '../../games/registry.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// path -> JSON of every leaf (arrays of primitives count as one leaf, so a hand is one value).
export function leaves(value, path = '', out = new Map()) {
  if (value === null || typeof value !== 'object') { out.set(path, JSON.stringify(value)); return out; }
  if (Array.isArray(value) && value.every(v => v === null || typeof v !== 'object')) { out.set(path, JSON.stringify(value)); return out; }
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v]) : Object.entries(value);
  if (entries.length === 0) out.set(path, JSON.stringify(value));
  for (const [k, v] of entries) leaves(v, path ? `${path}.${k}` : k, out);
  return out;
}

const trivial = (json) => json === undefined || json === 'null' || json === 'false' || json === '0' || json === '""' || json === '[]' || json === '{}';

// Filled-in values in a leaf: strings, non-zero numbers and true (null, false, 0 and '' are blanks).
function info(json) {
  let n = 0;
  const walk = (v) => {
    if (v === null || v === false || v === 0 || v === '') return;
    if (typeof v === 'object') { for (const x of Object.values(v)) walk(x); return; }
    n += 1;
  };
  try { walk(JSON.parse(json)); } catch { n = json.length; }
  return n;
}

// Leaks in one state. A path where the players' views disagree is private to someone: the
// spectator must then show a blank, a value two or more seats share, or a value with fewer filled-in
// parts than every other seat's (the masked one). A path no player sees must be blank for the
// spectator. Seat ids are the same in every view, so per-seat keys line up.
export function findLeaks(rules, state, ids) {
  const spec = leaves(rules.view(state, null));
  const per = ids.map(id => leaves(rules.view(state, id)));
  const out = [];
  for (const [path, sv] of spec) {
    const vals = per.map(m => m.get(path));
    const present = vals.filter(v => v !== undefined);
    if (present.length === 0) {
      if (!trivial(sv)) out.push({ path, spectator: sv, why: 'only-spectator' });
      continue;
    }
    const distinct = new Set(present);
    if (distinct.size === 1 && present.length === vals.length) continue; // common knowledge
    if (trivial(sv)) continue; // nothing shown
    const same = present.filter(v => v === sv).length;
    if (same >= 2) continue; // what two seats both see
    const others = present.filter(v => v !== sv).map(info);
    if (same === 1) {
      // Equal to exactly one seat's value: fine only when that seat is the least informed (the
      // one guesser who sees the masked word); otherwise it is that seat's secret.
      if (others.length && info(sv) < Math.min(...others)) continue;
    } else if (info(sv) <= Math.min(...present.map(info))) {
      continue; // its own placeholder, no fuller than the least-informed seat's value
    }
    out.push({ path, spectator: sv.slice(0, 80), players: present.map(v => v.slice(0, 40)), why: 'private' });
  }
  return out;
}

export async function loadAll() {
  return loadGames({ warn: () => {} });
}

// Plays up to `steps` moves with easy bots (and deadlines), yielding every state.
export async function* playStates(game, seats, seed, steps = 40) {
  const rng = mulberry32(seed);
  const ids = Array.from({ length: seats }, (_, i) => `p${i + 1}x`);
  let now = 1_700_000_000_000;
  let state = game.rules.setup({ players: ids, options: defaults(game.rules), rng, now });
  yield { state, ids };
  for (let i = 0; i < steps; i++) {
    if (game.rules.result(state)) return;
    const actors = game.rules.actors(state) || [];
    let next = null;
    if (actors.length && game.botMove) {
      const who = actors[Math.floor(rng() * actors.length)];
      let res;
      try { res = await game.botMove(game.rules.view(state, who), who, 'easy', rng); } catch { res = null; }
      const move = res && typeof res === 'object' && 'move' in res ? res.move : res;
      if (move !== null && move !== undefined && !game.rules.validate(state, who, move)) {
        next = game.rules.apply(state, who, move, { rng, now });
      }
    }
    if (!next && typeof game.rules.deadline === 'function') {
      const d = game.rules.deadline(state);
      if (typeof d === 'number' && Number.isFinite(d)) { now = Math.max(now, d) + 1; next = game.rules.onDeadline(state, { rng, now }); }
    }
    if (!next) return;
    now += 1500;
    state = next;
    yield { state, ids };
  }
}

function defaults(rules) {
  const out = {};
  for (const [k, o] of Object.entries(rules.options || {})) if (o && Array.isArray(o.values)) out[k] = o.default !== undefined ? o.default : o.values[0];
  return out;
}
