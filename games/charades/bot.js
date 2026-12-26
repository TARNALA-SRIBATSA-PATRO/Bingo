// Dumb Charades bot. A bot cannot act in front of a camera, so as the actor it reveals sign cards:
// the kind of prompt, the number of words and a written mime. As a guesser it only guesses a bot's
// act (it can read the written mime, never a person's gestures) and needs more or fewer cards
// depending on difficulty. As the judge it accepts the claim. No learned weights: there is nothing
// here to learn from self-play.
import { BANK } from './prompts.js';

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));
const SKILL = { easy: 0.3, medium: 0.55, hard: 0.85 };

export function botMove(view, botId, difficulty, rng) {
  if (!view || view.phase === 'over' || (view.left || []).includes(botId)) return null;
  const actor = view.actor === botId;
  if (view.phase === 'ready') return actor ? { move: { type: 'start' }, thinkMs: between(rng, 2500, 4000) } : null;
  if (view.phase === 'confirm') return view.judge === botId ? { move: { type: 'confirm', ok: true }, thinkMs: between(rng, 1500, 3000) } : null;
  if (view.phase !== 'act' || view.teams[botId] !== view.turn) return null;
  if (actor) {
    return view.mime.length < 3 ? { move: { type: 'mime' }, thinkMs: between(rng, 2500, 4500) } : null;
  }
  const mime = view.mime.find((m) => m.kind === 'mime');
  if (!mime) return null;
  const answer = BANK.find((p) => (view.lang === 'hi' ? p.mimeHi : p.mimeEn) === mime.value);
  if (!answer) return null;
  const right = rng() < (SKILL[difficulty] ?? SKILL.medium);
  const pool = BANK.filter((p) => p.cat === answer.cat);
  const text = (right ? answer : pool[Math.floor(rng() * pool.length)])[view.lang];
  return { move: { type: 'guess', text }, thinkMs: between(rng, 4000, 8000) };
}

export default botMove;
