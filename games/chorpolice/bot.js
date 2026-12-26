// Chor Police bot. It reads only its own view.
//
// The only real decision in the game is the seeker's (Mantri's, or Sipahi's by option) guess between the two hidden players. The
// chits are dealt by a fair shuffle every round, and the view exposes nothing that correlates
// with who holds the Chor chit (past rounds say nothing about the next deal). So there is no
// signal to learn and no trained policy: every difficulty guesses uniformly at random, which is
// also the best possible strategy (50 percent). Difficulty only changes how long the bot
// appears to think. The Raja's call is a tap after a short, human-like pause.

const between = (rng, lo, hi) => Math.round(lo + rng() * (hi - lo));

export function botMove(view, botId, difficulty, rng) {
  if (!view || (view.left || []).includes(botId)) return null;
  if (view.phase === 'call' && view.raja === botId) {
    return { move: { type: 'call' }, thinkMs: between(rng, 700, 1600) };
  }
  const seeker = view.seeker !== undefined ? view.seeker : view.mantri;
  if (view.phase === 'guess' && seeker === botId) {
    const s = (view.suspects || []).filter(id => id !== botId);
    if (!s.length) return null;
    const target = s[Math.min(s.length - 1, Math.floor(rng() * s.length))];
    const slow = difficulty === 'easy' ? [1600, 3000] : difficulty === 'hard' ? [1200, 2400] : [1400, 2800];
    return { move: { type: 'guess', target }, thinkMs: between(rng, slow[0], slow[1]) };
  }
  return null;
}

export default botMove;
