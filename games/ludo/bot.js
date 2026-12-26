// Ludo bots.
//   easy:   plays the obvious move (capture, home, out on a 6) about half the time, else any token.
//   medium: a human-style rule list (mediumChoice); guards only its advanced tokens.
//   hard:   1-ply position value (hardChoice): progress of every token, the chance each one is hit
//           next turn, captures, extra turns and the threats it poses. The parameters are tuned by
//           seeded self-play against medium (tools/train-ludo.mjs -> games/ludo/policy.json).
import policy from './policy.json' with { type: 'json' };
import { BASE, HOME, LAST_TRACK, TRACK_LEN, absCell, isSafeCell, target, capturesAt } from './index.js';

export const PARAMS = ['out', 'col', 'home', 'risk', 'capOpp', 'extra', 'oppRisk'];
export const DEFAULT_PARAMS = { out: 16, col: 24, home: 20, risk: 1, capOpp: 0.8, extra: 6, oppRisk: 0.15 };

// Distance (1..6) from each opponent token behind `cell` that could land on it with one roll.
function attackers(tokens, players, seats, me, cell, mine) {
  let n = 0;
  if (cell === null || isSafeCell(cell)) return 0;
  for (const pid of players) {
    if ((pid === me) !== mine || !tokens[pid]) continue;
    const seat = seats[pid];
    for (const q of tokens[pid]) {
      const a = absCell(seat, q);
      if (a === null) continue;
      const d = (cell - a + TRACK_LEN) % TRACK_LEN;
      if (d >= 1 && d <= 6 && q + d <= LAST_TRACK) n++;
    }
  }
  return n;
}
// Opponent tokens that could land on absolute `cell` with one roll.
const threatsTo = (view, me, cell) => attackers(view.tokens, view.players, view.seats, me, cell, false);

// Worth of a token at relative position q: progress plus a bonus for being out, safe in the home
// column, or finished.
const worth = (q, p) => (q === BASE ? 0 : q === HOME ? 57 + p.home : q > LAST_TRACK ? q + 1 + p.col : q + 1 + p.out);

// Value of the position after moving `token` with `die`, from `me`'s point of view.
export function moveValue(view, me, token, die, p = DEFAULT_PARAMS) {
  const tokens = {};
  for (const pid of view.players) tokens[pid] = view.tokens[pid] ? view.tokens[pid].slice() : null;
  const from = tokens[me][token];
  const t = target(from, die);
  const caps = t <= LAST_TRACK ? capturesAt(view, me, t) : [];
  tokens[me][token] = t;
  let v = 0;
  for (const c of caps) { v += p.capOpp * worth(c.from, p); tokens[c.player][c.token] = BASE; }
  if (die === 6 || caps.length || t === HOME) v += p.extra; // another roll
  const mySeat = view.seats[me];
  for (const q of tokens[me]) {
    const k = attackers(tokens, view.players, view.seats, me, absCell(mySeat, q), false);
    v += worth(q, p) * (1 - p.risk * (1 - (5 / 6) ** k));
  }
  for (const pid of view.players) {
    if (pid === me || !tokens[pid]) continue;
    for (const q of tokens[pid]) {
      const k = attackers(tokens, view.players, view.seats, me, absCell(view.seats[pid], q), true);
      if (k) v += p.oppRisk * (1 - (5 / 6) ** k) * worth(q, p);
    }
  }
  return v;
}

// Best token by position value; ties keep the first (deterministic).
export function hardChoice(view, me, legal, die, p = policy.params || DEFAULT_PARAMS) {
  let best = legal[0], bestV = -Infinity;
  for (const i of legal) {
    const v = moveValue(view, me, i, die, p);
    if (v > bestV + 1e-9) { bestV = v; best = i; }
  }
  return best;
}

// Medium: capture > reach home > bring a token out on a 6 > step into the home column > land on a
// safe square; keeps tokens past the halfway point out of reach; otherwise advances the furthest.
export const MEDIUM_GUARD_FROM = 30;
export function mediumChoice(view, me, legal, die) {
  const toks = view.tokens[me];
  const seat = view.seats[me];
  const out = toks.filter((q) => q !== BASE && q !== HOME).length;
  let best = legal[0], bestS = -Infinity;
  for (const i of legal) {
    const p = toks[i];
    const t = target(p, die);
    const toCell = t <= LAST_TRACK ? absCell(seat, t) : null;
    let sc = p === BASE ? 0 : p + 1;
    if (toCell !== null && capturesAt(view, me, t).length) sc += 2000;
    else if (t === HOME) sc += 1000;
    else if (p === BASE) sc += out <= 1 ? 700 : 120;
    else if (p <= LAST_TRACK && t > LAST_TRACK) sc += 300;
    else if (toCell !== null && isSafeCell(toCell)) sc += 60;
    if (t >= MEDIUM_GUARD_FROM && toCell !== null && threatsTo(view, me, toCell) > 0) sc -= 150;
    if (sc > bestS) { bestS = sc; best = i; }
  }
  return best;
}

const unit = (rng) => Math.min(Math.max(Number(rng()) || 0, 0), 0.999);
const think = (rng, lo, hi) => Math.round(lo + unit(rng) * (hi - lo));

function easyChoice(view, me, legal, die, rng) {
  if (unit(rng) < 0.5) return mediumChoice(view, me, legal, die);
  return legal[Math.floor(unit(rng) * legal.length)];
}

// Pacing: a short pause before rolling; a move takes longer when there are more real options
// (distinct squares) or something is at stake (a capture on offer, a token under threat).
function moveThink(view, me, legal, rng) {
  const toks = view.tokens[me];
  const seat = view.seats[me];
  const distinct = new Set(legal.map((i) => toks[i])).size;
  let stake = 0;
  for (const i of legal) {
    const t = target(toks[i], view.die);
    if ((t <= LAST_TRACK && capturesAt(view, me, t).length) || threatsTo(view, me, absCell(seat, toks[i])) > 0) { stake = 1; break; }
  }
  const lo = 600 + 120 * Math.min(Math.max(distinct - 1, 0), 3) + 120 * stake;
  return think(rng, lo, lo + 500);
}

export function botMove(view, botId, difficulty = 'medium', rng = () => 0.5) {
  if (!view || view.phase === 'over' || view.turn !== botId) return { move: null, thinkMs: 0 };
  if (view.phase === 'roll') return { move: { type: 'roll' }, thinkMs: think(rng, 550, 900) };
  const legal = view.legal || [];
  if (!legal.length) return { move: null, thinkMs: 0 };
  let token;
  if (difficulty === 'easy') token = easyChoice(view, botId, legal, view.die, rng);
  else if (difficulty === 'hard') token = hardChoice(view, botId, legal, view.die);
  else token = mediumChoice(view, botId, legal, view.die);
  return { move: { type: 'move', token }, thinkMs: moveThink(view, botId, legal, rng) };
}
