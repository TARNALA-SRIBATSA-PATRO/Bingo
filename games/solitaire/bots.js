// Shared pieces for the solitaire bots (games/<id>/bot.js): a human-like pace and the "give up" rule.
// A solitaire bot plays its own copy of the deal and only ever sees its own view (face-down cards
// are null), so it plays fair. Every call must stay well under 100 ms (see games/README.md).

// How long a move should appear to take, in ms. kind: 'draw' (turning the stock), 'move', 'auto'.
const PACE = {
  easy: { draw: [1100, 1900], move: [2200, 3800], auto: [1200, 1800] },
  medium: { draw: [750, 1300], move: [1500, 2700], auto: [900, 1400] },
  hard: { draw: [550, 950], move: [1100, 2000], auto: [700, 1100] },
};
// scale stretches the pace for games where a human thinks longer per move (FreeCell).
export function pace(kind, difficulty, rng = Math.random, scale = 1) {
  const p = (PACE[difficulty] || PACE.medium)[kind] || PACE.medium.move;
  return Math.round((p[0] + (p[1] - p[0]) * rng()) * scale);
}

export const LEVEL = (d) => (d === 'easy' || d === 'hard' ? d : 'medium');

// Pick the best-scored option; with probability `slip` take a random positive one instead.
export function choose(scored, rng, slip = 0) {
  const ok = scored.filter((x) => x.s > -Infinity);
  if (!ok.length) return null;
  if (slip && rng() < slip) return ok[Math.floor(rng() * ok.length)];
  let best = ok[0];
  for (const x of ok) if (x.s > best.s) best = x;
  return best;
}
