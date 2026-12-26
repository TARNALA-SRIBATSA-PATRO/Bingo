// Would You Rather bot. It reads only its own view. It votes along the hand-written lean of the
// prompt with some chance, and guesses the majority from that same lean: hard trusts it, medium
// mostly does, easy tosses a coin. The strength of the trust comes from tools/train-wouldyourather.mjs.
import { PROMPTS } from './prompts.js';
import policy from './policy.json' with { type: 'json' };

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

export function botMove(view, botId, difficulty, rng, weights = policy) {
  if (!view || view.phase !== 'vote' || view.mine || (view.left || []).includes(botId)) return null;
  const p = PROMPTS.find((x) => x[view.lang][0] === view.options[0] && x[view.lang][1] === view.options[1]);
  const lean = p ? p.lean / 10 : 0.5;
  const pick = rng() < lean ? 0 : 1;
  const likely = lean === 0.5 ? pick : lean > 0.5 ? 0 : 1;
  const trust = difficulty === 'hard' ? weights.hard : difficulty === 'easy' ? weights.easy : weights.medium;
  const guess = rng() < trust ? likely : 1 - likely;
  return { move: { type: 'vote', pick, guess }, thinkMs: between(rng, 1800, 5500) };
}

export default botMove;
