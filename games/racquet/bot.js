// Shared bot for the racquet games. It reads only its own view (the same court both players see).
// A choice is a gesture, exactly what a person's swipe produces: an intent (soft, deep, flat, hard)
// and an aim across the court relative to where the opponent stands. The hard bot picks from
// weights learned by self-play (tools/train-<id>.mjs -> games/<id>/policy.json); easy and medium
// pick more loosely. Timing error is drawn per shot from the difficulty's spread; the bot "swipes"
// by answering after exactly its offset, so the server checks it like a person.

export const INTENTS = {
  badminton: [
    { tap: true, depth: 0.5, power: 0.3 },             // drop or net shot
    { depth: 0.9, power: 0.45 },                       // clear or lift
    { depth: 0.35, power: 0.6 },                       // drive
    { depth: 0.75, power: 0.92 },                      // smash when high, else a hard drive
  ],
  tabletennis: [
    { tap: true, depth: 0.5, power: 0.35 },            // push
    { down: true, depth: 0.7, power: 0.4 },            // chop
    { depth: 0.6, power: 0.55 },                       // loop
    { depth: 0.7, power: 0.9 },                        // smash when high, else a hard loop
  ],
};
export const AIMS = [0.85, 0.5, 0, -0.5];               // + = away from the opponent
export const N_ACTIONS = 16;

// Spread of the timing error as a share of the window, and how often an out ball is left.
export const LEVELS = {
  easy: { sigma: 0.85, leave: 0.45, temp: 3 },
  medium: { sigma: 0.56, leave: 0.75, temp: 3 },
  hard: { sigma: 0.24, leave: 0.97, temp: 0.25 },
};

export function situation(view, botId) {
  const b = view.ball;
  if (!b || view.phase === 'serve') return 'serve';
  const deep = b.to.y >= 0.55 ? 'd' : 's';
  return `${b.shot}:${b.high ? 'h' : 'l'}:${deep}`;
}

function gauss(rng) {
  const u = Math.max(1e-12, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function choose(weights, temp, rng) {
  if (!weights) return Math.floor(rng() * N_ACTIONS) % N_ACTIONS;
  let m = -Infinity;
  for (const w of weights) m = Math.max(m, w);
  const ex = weights.map(w => Math.exp((w - m) / Math.max(0.05, temp)));
  const sum = ex.reduce((a, b) => a + b, 0);
  let r = rng() * sum;
  for (let i = 0; i < ex.length; i++) { r -= ex[i]; if (r <= 0) return i; }
  return ex.length - 1;
}

// Turns an action index into a move gesture in the bot's own frame.
export function gestureFor(kind, view, botId, action) {
  const intent = INTENTS[kind][Math.floor(action / 4) % 4];
  const aim = AIMS[action % 4];
  const opp = view.players[0] === botId ? view.players[1] : view.players[0];
  const sgn = view.players[0] === botId ? 1 : -1;
  // Opponent x in the bot's frame (seen from the bot's end the opponent's court is mirrored).
  const oppX = (view.pos?.[opp]?.x || 0) * sgn;
  const awayDir = oppX > 0.05 ? -1 : oppX < -0.05 ? 1 : (action % 2 ? 1 : -1);
  const ax = Math.max(-1, Math.min(1, awayDir * aim));
  const g = { type: 'hit', ax, depth: intent.depth, power: intent.power };
  if (intent.tap) g.tap = true;
  if (intent.down) g.down = true;
  return g;
}

export function makeBot(kind, policy) {
  const table = (policy && policy.weights) || {};
  function botMove(view, botId, difficulty, rng) {
    if (!view || view.phase === 'over' || view.phase === 'point') return { move: null, thinkMs: 400 };
    const lv = LEVELS[difficulty] || LEVELS.medium;
    if (view.phase === 'serve') {
      if (view.server !== botId) return { move: null, thinkMs: 400 };
      const w = difficulty === 'easy' ? null : table.serve;
      const a = choose(w, lv.temp, rng);
      const g = gestureFor(kind, view, botId, a);
      return { move: { ...g, offset: 0 }, thinkMs: 700 + Math.floor(rng() * 700) };
    }
    const b = view.ball;
    if (!b || b.recv !== botId) return { move: null, thinkMs: 400 };
    if (b.fault && rng() < lv.leave) {
      const offset = b.T + b.W + 20;
      return { move: { type: 'leave', offset }, thinkMs: offset };
    }
    const key = situation(view, botId);
    const w = difficulty === 'easy' ? null : table[key];
    const a = choose(w, lv.temp, rng);
    const g = gestureFor(kind, view, botId, a);
    const sigma = difficulty === 'hard' && policy && typeof policy.sigma === 'number' ? policy.sigma : lv.sigma;
    const e = Math.round(gauss(rng) * sigma * b.W);
    const offset = Math.max(0, b.T + e);
    return { move: { ...g, offset }, thinkMs: Math.max(150, offset) };
  }
  return { botMove };
}

// Random baseline: any action, sloppy timing.
export function randomMove(kind, view, botId, rng) {
  if (view.phase === 'serve') return { move: { ...gestureFor(kind, view, botId, Math.floor(rng() * N_ACTIONS)), offset: 0 }, thinkMs: 500 };
  const b = view.ball;
  const g = gestureFor(kind, view, botId, Math.floor(rng() * N_ACTIONS));
  const offset = Math.max(0, b.T + Math.round(gauss(rng) * 0.75 * b.W));
  return { move: { ...g, offset }, thinkMs: Math.max(150, offset) };
}
