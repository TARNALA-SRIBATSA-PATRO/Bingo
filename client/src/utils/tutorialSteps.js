// The guided practice game as a pure step machine (no React, no DOM), so it can be unit tested.
// components/TutorialLayer.jsx feeds it a snapshot of the game and renders the current step.
//
// A step either waits for something to happen in the game (`wait`) or for the player to press
// Next (`info`). The last step, 'ready', is the closing card. `furthest` is the furthest step
// reached: a step before it is being reviewed (after Back) and shows Next instead of waiting.

export const STEPS = [
  // anchor: the element the tip points at; holes: what stays lit; allow: what can be pressed.
  { id: 'fill', screen: 'setup', anchor: 'setup-shuffle', holes: ['setup-card', 'setup-shuffle'], allow: ['setup-card', 'setup-shuffle'], wait: 'cardFull' },
  { id: 'start', screen: 'setup', anchor: 'setup-submit', holes: ['setup-submit'], allow: ['setup-submit'], wait: 'playing' },
  { id: 'turn', screen: 'game', anchor: 'suggested', holes: ['suggested', 'call-bar'], allow: ['suggested', 'call-bar'], wait: 'myCall' },
  { id: 'bot', screen: 'game', anchor: 'game-card', holes: ['game-card'], allow: [], info: true, ready: 'botCall' },
  { id: 'lines', screen: 'game', anchor: 'lines', holes: ['lines'], allow: [], info: true },
  // Free play: nothing dimmed or blocked; the tip keeps clear of `avoid`.
  { id: 'finish', screen: 'game', anchor: null, holes: [], avoid: ['game-card', 'call-bar', 'lines'], allow: null, wait: 'finished', free: true },
  { id: 'ready', screen: 'any', anchor: null, holes: [], allow: [], final: true }
];

// The steps counted in "Step 1 of 6".
export const COUNTED = STEPS.filter(s => !s.final).length;

export function stepAt(index) {
  return STEPS[Math.max(0, Math.min(STEPS.length - 1, index | 0))];
}

export function indexOf(id) {
  return STEPS.findIndex(s => s.id === id);
}

export function initialState() {
  return { index: 0, furthest: 0, exitAsk: false, skipped: false };
}

// snap: { screen: 'setup' | 'game' | null, cardFull, status, myCalls, botCalls }
function conditionMet(cond, snap) {
  if (!snap) return false;
  switch (cond) {
    case 'cardFull': return Boolean(snap.cardFull) || snap.status === 'playing' || snap.status === 'finished';
    case 'playing': return snap.status === 'playing' || snap.status === 'finished';
    case 'myCall': return (snap.myCalls || 0) >= 1 || snap.status === 'finished';
    case 'botCall': return (snap.botCalls || 0) >= 1 || snap.status === 'finished';
    case 'finished': return snap.status === 'finished';
    default: return false;
  }
}

export function isReviewing(state) {
  return state.index < state.furthest;
}

// Whether Next is offered and enabled for the current step.
export function nextState(state, snap) {
  const step = stepAt(state.index);
  if (step.final) return { show: false, enabled: false };
  if (isReviewing(state)) return { show: true, enabled: true };
  if (step.info) return { show: true, enabled: step.ready ? conditionMet(step.ready, snap) : true };
  return { show: false, enabled: false };
}

function goTo(state, index) {
  const i = Math.max(0, Math.min(STEPS.length - 1, index));
  return { ...state, index: i, furthest: Math.max(state.furthest, i), exitAsk: false };
}

// Move along with the game: a finished round jumps to the closing card; a step that waits for
// something moves on once it happened; a step meant for another screen (after a reload, or the
// game moving on while a tip was open) catches up with the screen in front of the player.
export function sync(state, snap) {
  if (!snap) return state;
  let s = state;
  if (snap.status === 'finished' && !stepAt(s.index).final) return goTo(s, indexOf('ready'));
  // Catch up with the screen: the game screen never shows a card-setup step.
  if (snap.screen === 'game' && stepAt(s.index).screen === 'setup') {
    s = goTo(s, conditionMet('myCall', snap) ? indexOf('finish') : indexOf('turn'));
  }
  for (let guard = 0; guard < STEPS.length; guard++) {
    const step = stepAt(s.index);
    if (isReviewing(s) || !step.wait || !conditionMet(step.wait, snap)) break;
    s = goTo(s, s.index + 1);
  }
  return s;
}

export function next(state, snap) {
  const n = nextState(state, snap);
  if (!n.show || !n.enabled) return state;
  return goTo(state, state.index + 1);
}

// Back goes to the previous step on the same screen; with none left it asks to leave.
// A second Back while the question is open closes the question.
export function back(state) {
  if (state.exitAsk) return { ...state, exitAsk: false };
  const step = stepAt(state.index);
  if (step.final) return state;
  const prev = state.index > 0 ? stepAt(state.index - 1) : null;
  if (prev && prev.screen === step.screen) return { ...state, index: state.index - 1, exitAsk: false };
  return { ...state, exitAsk: true };
}

export function cancelExit(state) {
  return { ...state, exitAsk: false };
}

// "Skip to the end" in the last playing step: straight to the closing card.
export function skipToEnd(state) {
  return { ...goTo(state, indexOf('ready')), skipped: true };
}

// ---- Tip placement ----------------------------------------------------------------------------
// rect: { left, top, width, height }. Places a bubble of size { w, h } next to `anchor` inside the
// viewport { w, h } so that it never covers the anchor, and covers none of `holes` when it can.

export function intersects(a, b, pad = 0) {
  if (!a || !b) return false;
  return a.left < b.left + b.width + pad && a.left + a.width + pad > b.left
    && a.top < b.top + b.height + pad && a.top + a.height + pad > b.top;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function placeBubble({ anchor, holes = [], bubble, viewport, margin = 12, gap = 12, insets = {} }) {
  const top0 = margin + (insets.top || 0);
  const bottom0 = viewport.h - margin - (insets.bottom || 0);
  const left0 = margin;
  const right0 = viewport.w - margin;
  const w = Math.min(bubble.w, right0 - left0);
  const h = bubble.h;
  if (!anchor) {
    // Nothing to point at: the bottom or the top edge, whichever leaves the lit parts clear.
    const left = Math.round((viewport.w - w) / 2);
    const edges = [
      { side: 'bottom', left, top: Math.round(Math.max(top0, bottom0 - h)) },
      { side: 'top', left, top: Math.round(top0) },
      // Wide screens: beside the lit parts, in the middle of the height.
      { side: 'right', left: Math.round(right0 - w), top: Math.round(Math.max(top0, (viewport.h - h) / 2)) },
      { side: 'left', left: Math.round(left0), top: Math.round(Math.max(top0, (viewport.h - h) / 2)) }
    ];
    const free = edges.find(e => !holes.some(r => intersects({ left: e.left, top: e.top, width: w, height: h }, r)));
    return free || { ...edges[1], squeezed: holes.length > 0 };
  }
  const cx = anchor.left + anchor.width / 2;
  const cy = anchor.top + anchor.height / 2;
  const hx = clamp(cx - w / 2, left0, right0 - w);
  const vy = clamp(cy - h / 2, top0, bottom0 - h);
  const candidates = [
    { side: 'bottom', left: hx, top: anchor.top + anchor.height + gap },
    { side: 'top', left: hx, top: anchor.top - gap - h },
    { side: 'right', left: anchor.left + anchor.width + gap, top: vy },
    { side: 'left', left: anchor.left - gap - w, top: vy }
  ].filter(c => c.left >= left0 - 0.5 && c.left + w <= right0 + 0.5 && c.top >= top0 - 0.5 && c.top + h <= bottom0 + 0.5);

  const box = c => ({ left: c.left, top: c.top, width: w, height: h });
  const clear = candidates.find(c => !holes.some(r => intersects(box(c), r)));
  const pick = clear || candidates.find(c => !intersects(box(c), anchor));
  if (pick) return { left: Math.round(pick.left), top: Math.round(pick.top), side: pick.side };

  // No room next to the anchor: the screen edge farther from it, which covers the least of it.
  const spaceAbove = anchor.top - top0;
  const spaceBelow = bottom0 - (anchor.top + anchor.height);
  const top = spaceBelow >= spaceAbove ? bottom0 - h : top0;
  return { left: Math.round(hx), top: Math.round(top), side: spaceBelow >= spaceAbove ? 'bottom' : 'top', squeezed: true };
}
