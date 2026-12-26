// Memory Match bot. Heuristic, not learned from play: Memory has no real decisions beyond "what do
// I remember", so strength is purely a memory model. tools/train-memory.mjs only tunes the three
// numbers per difficulty (capacity, retention, slip) so each level lands on a target win rate against a
// simulated reference human, and writes them to policy.json.
//
// The bot reads only the public view (faces of matched and flipped cards). It remembers faces it
// has seen flipped, keeps at most `capacity` of the most recent ones, forgets with age, and
// sometimes slips. A view is stateless, so memory is kept per bot in `memories`; call
// observe(view, botId) on every state change (the engine can do it for all bots) so the bot also
// notices its rivals' flips. botMove observes the view it is given as well.

import policy from './policy.json' with { type: 'json' };

export const PARAMS = policy.params;

export function newMemory() {
  return { deckId: null, step: 0, seen: {}, prev: [] };
}

// Record the faces currently visible. Safe to call any number of times with the same view.
export function observe(mem, view) {
  if (mem.deckId !== view.deckId) {
    mem.deckId = view.deckId; mem.step = 0; mem.seen = {}; mem.prev = [];
  }
  for (const i of view.flipped) {
    if (!mem.prev.includes(i)) {
      mem.step += 1;
      mem.seen[i] = { face: view.cards[i], step: mem.step };
    }
  }
  mem.prev = view.flipped.slice();
  for (let i = 0; i < view.owners.length; i++) if (view.owners[i] !== null) delete mem.seen[i];
}

// Cards the bot currently "recalls": newest `capacity`, each kept with probability retention^age.
function recalled(mem, params, rng, exclude) {
  const list = Object.keys(mem.seen)
    .map((k) => ({ index: Number(k), ...mem.seen[k] }))
    .filter((e) => !exclude.includes(e.index))
    .sort((a, b) => b.step - a.step)
    .slice(0, params.capacity);
  return list.filter((e) => rng() < Math.pow(params.retention, mem.step - e.step));
}

const pick = (arr, rng) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];

// Core decision, shared with the trainer. Returns the card index to flip.
export function decide(view, mem, params, rng) {
  observe(mem, view);
  const hidden = [];
  for (let i = 0; i < view.cards.length; i++) {
    if (view.owners[i] === null && !view.flipped.includes(i)) hidden.push(i);
  }
  if (!hidden.length) return null;
  const known = recalled(mem, params, rng, view.flipped);
  const knownIdx = new Set(known.map((e) => e.index));
  const unknown = hidden.filter((i) => !knownIdx.has(i));
  const guess = () => pick(unknown.length ? unknown : hidden, rng);
  const slip = rng() < params.slip;

  if (view.flipped.length === 1) {
    const face = view.cards[view.flipped[0]];
    const mate = known.find((e) => e.face === face && hidden.includes(e.index));
    if (mate && !slip) return mate.index;
    return guess();
  }
  // First flip of a turn: complete a remembered pair if there is one.
  const byFace = {};
  for (const e of known) {
    if (!hidden.includes(e.index)) continue;
    (byFace[e.face] = byFace[e.face] || []).push(e.index);
  }
  const pair = Object.values(byFace).find((l) => l.length >= 2);
  if (pair && !slip) return pair[0];
  return guess();
}

const memories = new Map();

function memoryFor(botId) {
  let m = memories.get(botId);
  if (!m) { m = newMemory(); memories.set(botId, m); }
  return m;
}

export function botObserve(view, botId) {
  if (view && Array.isArray(view.flipped)) observe(memoryFor(botId), view);
}

export function botMove(view, botId, difficulty = 'medium', rng = Math.random) {
  if (!view || view.phase !== 'play' || view.turn !== botId) return null;
  const params = PARAMS[difficulty] || PARAMS.medium;
  const index = decide(view, memoryFor(botId), params, rng);
  if (index === null) return null;
  const thinkMs = Math.round(600 + rng() * 800);
  return { move: { type: 'flip', index }, thinkMs };
}

export { observe as observeView };
