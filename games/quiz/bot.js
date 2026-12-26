// Quiz Antakshari bot.
//
// Honest note on knowledge: the view hides the correct option, so the bot cannot read it there.
// Instead it looks the question id up in a bank through makeBot(lookup). The default botMove below
// uses the offline pool (client, offline games only); server/bot.js binds the online pool, which
// never leaves the server. What makes it a believable opponent is not knowledge but a
// per-difficulty accuracy roll (by question difficulty) and a lognormal response time. The
// parameters in policy.json are fitted by tools/train-quiz.mjs so each difficulty lands near a
// target win rate against a simulated human (easy ~30 %, medium ~50 %, hard ~70 %). This is a
// fitted behaviour model, not a game-tree learner: the quiz has no strategy to learn except
// speed and accuracy. Category picking is a uniform random choice.
import POLICY from './policy.json' with { type: 'json' };
import { lookup } from './index.js';

export { POLICY };

const logit = (p) => Math.log(p / (1 - p));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

export function gauss(rng) {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// Shared by the bot and the simulated humans: chance of a right answer and the response time.
export function accuracy(base, qDiff, shift) {
  const b = Math.min(0.995, Math.max(0.05, base.acc[qDiff - 1] ?? base.acc[1]));
  return sigmoid(logit(b) + shift);
}
export function responseMs(base, qDiff, speed, rng) {
  const med = base.medianMs[qDiff - 1] ?? base.medianMs[1];
  return Math.max(base.floorMs, Math.round(med * Math.exp(speed + base.sigma * gauss(rng))));
}

export const makeBot = (lookup) => function botMove(view, botId, difficulty, rng, policy = POLICY) {
  if (!view) return null;
  const par = policy.difficulty[difficulty] || policy.difficulty.medium;
  if (view.phase === 'question') {
    if (view.mine || !view.active?.includes(botId)) return null;
    const info = lookup(view.q?.id);
    if (!info) return null;
    const right = rng() < accuracy(policy.base, info.diff, par.skill);
    let choice = info.answer;
    if (!right) {
      const wrong = [0, 1, 2, 3].filter((i) => i !== info.answer);
      choice = wrong[Math.floor(rng() * wrong.length)];
    }
    const thinkMs = responseMs(policy.base, info.diff, par.speed, rng);
    return { move: { type: 'answer', choice }, thinkMs };
  }
  if (view.phase === 'pick' && view.pickerId === botId && view.offered?.length) {
    const id = view.offered[Math.floor(rng() * view.offered.length)];
    return { move: { type: 'pick-category', id }, thinkMs: 800 + Math.floor(rng() * 1200) };
  }
  return null;
};

export const botMove = makeBot(lookup);
