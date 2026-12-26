// Cricket bot. It reads only its own view: the score, and the ball once it has been bowled (the
// same thing a person sees in the animation). It never sees the bowler's intent.
//
// Bowling: picks a delivery from a fixed menu. policy.json holds, for three match situations
// (wicket worth 4, 10 or 25 runs), the expected runs and wickets of every menu item against the
// trained batter; hard picks among the best with a little variety, medium is looser, easy is
// mostly random and has a shaky accuracy needle.
// Batting: puts the ball it sees into one of 80 classes (kind x 4 lengths x 5 lines) and plays the shot
// the trainer found best for that class and situation, with a timing error that grows from hard
// to easy. tools/train-cricket.mjs builds policy.json by self-play against the real engine.
import policy from './policy.json' with { type: 'json' };
import { gauss, MAX_LATE_MS } from './index.js';

export const KIND_IDX = { pace: 0, spin: 1, yorker: 2, bouncer: 3 };
export const LAMBDAS = [4, 10, 25];
export const TIMING_SD = { easy: 125, medium: 78, hard: 48 };
export const METER_SD = { easy: 0.2, medium: 0.1, hard: 0.045 };

// Bat menu: loft x dir x power (30 shots).
export const BAT_ACTIONS = [];
for (const loft of [false, true]) for (const dir of [-0.8, -0.4, 0, 0.4, 0.8]) for (const power of [0.5, 0.8, 1]) BAT_ACTIONS.push({ loft, dir, power });

// Bowl menu.
export const BOWL_ACTIONS = [];
for (const kind of ['pace', 'spin']) for (const line of [-0.55, -0.25, 0.05]) for (const length of [0.25, 0.5, 0.75]) for (const speed of kind === 'spin' ? [0.4] : [0.5, 0.9]) BOWL_ACTIONS.push({ kind, line, length, speed });
for (const kind of ['yorker', 'bouncer']) for (const line of [-0.4, -0.1, 0.1]) for (const speed of [0.5, 0.9]) BOWL_ACTIONS.push({ kind, line, length: kind === 'yorker' ? 0 : 1, speed });

export const N_CLASS = 80;
export function classOf(ball) {
  const k = KIND_IDX[ball.kind] ?? 0;
  const len = ball.pitch < 2.6 ? 0 : ball.pitch < 4.5 ? 1 : ball.pitch < 7 ? 2 : 3;
  const x = ball.x;
  const line = x < -0.5 ? 0 : x < -0.2 ? 1 : x < 0.1 ? 2 : x < 0.35 ? 3 : 4;
  return k * 20 + len * 5 + line;
}

// Which situation the batting side is in: index into LAMBDAS (0 = attack, 2 = protect wickets).
export function modeOf(view) {
  const inn = view.innings?.[view.inn];
  if (!inn) return 1;
  const wLeft = view.wickets - inn.wkts;
  const bLeft = Math.max(1, view.ballsLeft);
  if (view.inn === 1 && view.need != null) {
    const rr = view.need / bLeft;
    if (rr > 1.9) return 0;
    if (rr < 0.9 && wLeft <= 2) return 2;
    return rr > 1.2 ? 0 : 1;
  }
  if (bLeft <= 6 && wLeft > 1) return 0;
  if (wLeft <= 1 && bLeft > 6) return 2;
  return 1;
}

// A person's timing spreads more the less time they have to see the ball.
export const timingSd = (lv, ball) => TIMING_SD[lv] * Math.max(0.85, Math.min(1.45, 1000 / Math.max(600, ball.travel || 1000)));

const level = d => (d === 'easy' || d === 'hard' ? d : 'medium');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const q2 = v => Math.round(v * 100) / 100;

export function chooseBowl(view, difficulty, rng, table = policy) {
  const lv = level(difficulty);
  const mode = modeOf(view);
  const lam = LAMBDAS[mode];
  const vals = table.bowl?.[mode];
  let idx;
  if (!vals || lv === 'easy' && rng() < 0.6) idx = Math.floor(rng() * BOWL_ACTIONS.length);
  else {
    // Variety, the way a real bowler mixes it up so the batter cannot sit on one ball: a kind used
    // in the last two balls is marked down, more so the more of the over it has taken; never three of
    // a kind in a row, and at most two yorkers (the batter's best read) in any six balls.
    const recent = (view.innings?.[view.inn]?.balls || []).slice(-6).map(b => b.k);
    const last2 = recent.slice(-2);
    const count = (list, k) => list.reduce((n, x) => n + (x === k ? 1 : 0), 0);
    const banned = k => (last2.length === 2 && last2[0] === k && last2[1] === k) || (k === 'yorker' && count(recent, k) >= 2);
    const score = vals.map(([r, w], i) => {
      const k = BOWL_ACTIONS[i].kind;
      if (banned(k)) return -1e9;
      return -(r - lam * w) - 0.5 * count(last2, k) - 0.25 * count(recent, k);
    });
    const temp = lv === 'hard' ? 0.15 : 0.4;
    const mx = Math.max(...score);
    const ws = score.map(s => Math.exp((s - mx) / temp));
    let t = rng() * ws.reduce((a, b) => a + b, 0);
    idx = 0;
    while (idx < ws.length - 1 && (t -= ws[idx]) > 0) idx++;
  }
  const a = BOWL_ACTIONS[idx];
  const meter = clamp(0.5 + gauss(rng) * METER_SD[lv], 0, 1);
  return { type: 'bowl', kind: a.kind, line: a.line, length: a.length, speed: a.speed, meter: q2(meter) };
}

export function chooseBat(view, difficulty, rng, table = policy) {
  const lv = level(difficulty);
  const ball = view.ball;
  const mode = modeOf(view);
  const cls = classOf(ball);
  let ai = table.bat?.[mode]?.[cls];
  if (ai == null || (lv === 'easy' && rng() < 0.45) || (lv === 'medium' && rng() < 0.15)) ai = Math.floor(rng() * BAT_ACTIONS.length);
  const a = BAT_ACTIONS[ai];
  const t = Math.round(clamp(ball.arrive + gauss(rng) * timingSd(lv, ball), 0, ball.arrive + MAX_LATE_MS));
  const leave = lv !== 'easy' && mode !== 0 && ball.x < -0.5 && !view.freeHit;
  return {
    type: 'bat',
    shot: leave ? 'leave' : 'play',
    t,
    dir: a.dir,
    power: a.power,
    loft: a.loft || (view.freeHit && lv === 'hard'),
    run: mode === 0,
  };
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase === 'over') return null;
  if (view.phase === 'bowl' && view.bowl === botId) {
    return { move: chooseBowl(view, difficulty, rng), thinkMs: 900 + Math.floor(rng() * 900) };
  }
  if (view.phase === 'bat' && view.bat === botId && view.ball) {
    const move = chooseBat(view, difficulty, rng);
    // Appear to swing when the ball arrives, as everyone else sees it.
    return { move, thinkMs: Math.max(view.ball.arrive, move.t) + 150 };
  }
  return null;
}
