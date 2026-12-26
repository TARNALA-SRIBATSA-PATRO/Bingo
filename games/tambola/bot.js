// Tambola bots. Claiming is the only decision, so strength is how quickly a completed pattern is
// noticed. The numbers in policy.json were measured by self-play (tools/train-tambola.mjs).
// A bot uses only its own view: its tickets, the numbers called and which prizes are open.
import policy from './policy.json' with { type: 'json' };
import { PRIZES, POINTS, completedAt } from './index.js';

// A stable value in [0, 1) for one (game, bot, ticket, prize), so a slow bot stays slow about a
// pattern instead of rolling again every time it is asked.
function chance(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// How many further numbers pass before this bot notices; Infinity: it never does.
export function lagFor(table, r) {
  let acc = 0;
  for (let i = 0; i < table.lag.length; i++) {
    acc += table.lag[i];
    if (r < acc) return i;
  }
  return Infinity;
}

export function chooseClaim(view, botId, table) {
  const me = view?.me;
  if (!me || view.done || me.blocked > 0 || !view.called.length) return null;
  let best = null;
  for (const prize of PRIZES) {
    const p = view.prizes[prize];
    if (!p.open || p.winners.includes(botId)) continue;
    for (let i = 0; i < me.tickets.length; i++) {
      const at = completedAt(me.tickets[i], prize, view.called);
      if (at === null) continue;
      const lag = lagFor(table, chance(`${botId}:${prize}:${i}:${me.tickets[i].join()}`));
      if (view.called.length - at < lag) continue;
      if (!best || POINTS[prize] > POINTS[best]) best = prize;
    }
  }
  return best ? { t: 'claim', prize: best } : null;
}

export function botMove(view, botId, difficulty, rng) {
  const table = policy[difficulty] || policy.medium;
  const move = chooseClaim(view, botId, table);
  const [lo, hi] = table.think;
  return { move, thinkMs: Math.round(lo + rng() * (hi - lo)) };
}
